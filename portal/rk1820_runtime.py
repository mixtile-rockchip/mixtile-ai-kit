"""Install a trusted RK1820 userspace runtime without running the vendor installer."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading

ROOT = Path("/data/rk1820-runtime")
DEFAULT = Path(__file__).resolve().with_name("rk1820-default")
ROUTE = "/api/rk1820/runtime"
MAX_BYTES = 128 * 1024**2
LOCK = threading.Lock()
EVB1 = "ab51a8b9058fd695c799c1a4645092c231a7a19ae8b2357863994c614a8329f3"
LIBRARIES = ("lib/librknn3_api.so", "lib/librknn3_api_rkcp.so")
COMMANDS = ("rknn3_llm_cli", "rknn-smi")
FILES = (*LIBRARIES, *("bin/" + cmd for cmd in COMMANDS))


def trusted(digest):
    if digest == EVB1 or digest in os.getenv("RK1820_PACKAGE_SHA256", "").split():
        return True
    # Administrators can approve a later release without replacing the container.
    try:
        return digest in (ROOT / "trusted.sha256").read_text().split()
    except (OSError, ValueError):
        return False


def complete(folder):
    return (not folder.is_symlink()
            and all(not (folder / name).is_symlink() for name in ("lib", "bin"))
            and all((folder / f).is_file() and not (folder / f).is_symlink() for f in FILES)
            and all(os.access(folder / "bin" / cmd, os.X_OK) for cmd in COMMANDS))


def active():
    try:
        pointer = json.loads((ROOT / "active.json").read_bytes())
        digest = pointer["sha256"]
        if re.fullmatch("[a-f0-9]{64}", digest) and trusted(digest):
            if complete(ROOT / digest):
                return pointer
    except (OSError, ValueError, TypeError, KeyError):
        pass
    return None


def selected():
    current = active()
    if current:
        return ROOT / current["sha256"], current
    if complete(DEFAULT):
        return DEFAULT, dict(sha256=EVB1, smi_version="1.3.0")
    return None, {}


def environment(folder=None):
    env = dict(os.environ)
    if folder is None:
        folder, _ = selected()
        if not folder:
            return env
    for key, subdir in (("LD_LIBRARY_PATH", "lib"), ("PATH", "bin")):
        existing = env.get(key)
        env[key] = str(folder / subdir) + (os.pathsep + existing if existing else "")
    return env


def status():
    folder, info = selected()
    source = "bundled" if folder == DEFAULT else "uploaded" if folder else "missing"
    return dict(source=source, files=list(FILES) if folder else [], max_bytes=MAX_BYTES, **info)


def ready():
    return selected()[0] is not None


def launch(command, args):
    """Use a single runtime revision for the command and its shared libraries."""
    if command not in COMMANDS:
        raise SystemExit("Unknown RK1820 command.")
    folder, _ = selected()
    if not folder:
        raise SystemExit("Install the RK1820 runtime in Settings first.")
    program = folder / "bin" / command
    os.execve(program, [str(program), *args], environment(folder))


def receive(stream, size, archive):
    digest = hashlib.sha256()
    while size:
        chunk = stream.read(min(1024 * 1024, size))
        if not chunk:
            raise ValueError("Upload interrupted. Select the complete archive and try again.")
        archive.write(chunk)
        digest.update(chunk)
        size -= len(chunk)
    key = digest.hexdigest()
    if not trusted(key):
        raise ValueError(f"Untrusted package. Verify and approve SHA-256 {key} on the board before uploading.")
    archive.seek(0)
    return key


def unpack(archive, folder):
    wanted = {"system_root/" + name: name for name in FILES}
    total = 0
    with tarfile.open(fileobj=archive, mode="r|gz") as bundle:
        for entry in bundle:
            name = entry.name.removeprefix("./")
            if name not in wanted:
                continue
            path = folder / wanted[name]
            total += entry.size
            if not entry.isfile() or path.exists() or total > MAX_BYTES or entry.size < 64:
                raise ValueError("Invalid runtime archive member.")
            path.parent.mkdir(parents=True, exist_ok=True)
            with bundle.extractfile(entry) as src, path.open("xb") as out:
                header = src.read(20)
                if header[:6] != b"\x7fELF\x02\x01" or header[18:20] != b"\xb7\x00":
                    raise ValueError("The runtime must contain ARM64 Linux binaries.")
                out.write(header)
                shutil.copyfileobj(src, out, 1024 * 1024)
            if path.stat().st_size != entry.size:
                raise ValueError("Truncated runtime file.")
            path.chmod(0o755 if path.parent.name == "bin" else 0o644)
    if not complete(folder):
        raise ValueError("The package needs both RKNN3 libraries, rknn3_llm_cli and rknn-smi.")


def probe(folder, monitor):
    env = environment(folder)

    def run(*args, codes=(0,)):
        result = subprocess.run(args, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, errors="replace", timeout=12)
        return result.stdout if result.returncode in codes else ""

    buses = monitor.slots()
    if not buses:
        raise ValueError("No RK1820 card detected. Check the host driver and firmware.")
    # The EVB1 CLI prints usage and exits with 255 for --help.
    help_text = run(folder / "bin/rknn3_llm_cli", "--help", codes=(0, 255))
    if "rknn3_llm_cli" not in help_text or "--model" not in help_text:
        raise ValueError("The uploaded chat tool could not start with these libraries.")
    smi = run(folder / "bin/rknn-smi", "info")
    devices = monitor.parse_smi(smi, buses)["devices"]
    healthy = {d["bus"] for d in devices if d["status"] == "Online" and d.get("health") == "OK"}
    if healthy != set(buses):
        raise ValueError("rknn-smi could not verify all cards. Check the host driver and firmware.")
    for bus in buses:
        result = run(sys.executable, "-B", monitor.__file__, bus)
        if not any(line.startswith("CORE_MEMORY [{") for line in result.splitlines()):
            raise ValueError(f"RKNN3 could not query {bus}. Check the driver and package versions.")
    version = re.search(r"rknn-smi\s+Version:\s*([\w.-]+)", smi)
    return dict(cards=len(buses), smi_version=version[1] if version else "")


def save(candidate, destination):
    if not destination.exists() and not destination.is_symlink():
        candidate.rename(destination)
        return
    # Older installs of the same package only contained lib/. Verify those
    # libraries before adding the two tested commands in a single rename.
    programs = destination / "bin"
    upgrade = not programs.exists() and not programs.is_symlink()
    for rel in LIBRARIES if upgrade else FILES:
        saved = destination / rel
        if (destination.is_symlink() or saved.parent.is_symlink() or saved.is_symlink()
                or not saved.is_file() or saved.read_bytes() != (candidate / rel).read_bytes()):
            raise ValueError("The saved runtime has changed. Check the device storage.")
    if upgrade:
        (candidate / "bin").rename(programs)
    if not complete(destination):
        raise ValueError("Check runtime permissions on the data volume.")


def install(stream, length, pool, monitor):
    if not LOCK.acquire(blocking=False):
        raise BlockingIOError("Another upload is already in progress.")
    try:
        ROOT.mkdir(mode=0o700, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            stage = Path(tmp)
            with tempfile.TemporaryFile(dir=stage) as upload:
                key = receive(stream, length, upload)
                candidate = stage / "candidate"
                candidate.mkdir()
                unpack(upload, candidate)
            with pool.lock:
                if pool.leases:
                    raise BlockingIOError("Unload chat models and stop RK1820 jobs before installing.")
                info = dict(sha256=key, **probe(candidate, monitor))
                save(candidate, ROOT / key)
                pointer = stage / "active.json"
                pointer.write_text(json.dumps(info))
                os.replace(pointer, ROOT / "active.json")
                monitor.refresh()
                return status()
    finally:
        LOCK.release()


def handle(handler, send, pool, monitor):
    if handler.command == "GET":
        return send(200, status())
    headers = handler.headers
    host = headers.get("Host", "")
    if (handler.command != "POST" or not host or headers.get("X-RK1820-Upload") != "1"
            or headers.get("Origin") not in (None, "http://" + host, "https://" + host)
            or headers.get("Transfer-Encoding") or headers.get_content_type() != "application/octet-stream"):
        return send(403, dict(error="Invalid runtime upload request."))
    try:
        size = int(headers.get("Content-Length", "0"))
        if not 0 < size <= MAX_BYTES:
            return send(413, dict(error="Choose a nonempty installer up to 128 MiB."))
        return send(200, install(handler.rfile, size, pool, monitor))
    except BlockingIOError as e:
        return send(409, dict(error=str(e)))
    except ValueError as e:
        return send(400, dict(error=str(e)))
    except (tarfile.TarError, EOFError):
        return send(400, dict(error="Invalid or truncated .tgz archive."))
    except subprocess.TimeoutExpired:
        return send(422, dict(error="The runtime check timed out. The previous runtime remains selected."))
    except OSError:
        return send(500, dict(error="Check free space and runtime permissions on the data volume."))


if __name__ == "__main__":
    launch(sys.argv[1] if len(sys.argv) > 1 else "", sys.argv[2:])
