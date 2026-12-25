"""The host fetches updates from the project repository. Web requests contain no commands."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import tempfile
import time
from urllib.request import urlopen

import installer

ROOT = Path("/var/lib/mixtile-ai")
SOURCE = Path(__file__).resolve().parents[1]
APP = Path("/opt/mixtile-ai")
REPOSITORY = "mixtile-rockchip/mixtile-ai-kit"
FEED = f"https://github.com/{REPOSITORY}/releases/latest/download/latest.json"


def atomic(path, body, mode=0o600):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(body)
        os.fchmod(f.fileno(), mode)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def read(path):
    return json.loads(path.read_bytes()) if path.exists() else {}


def release():
    with urlopen(FEED, timeout=25) as stream:
        raw = stream.read(32769)
    if len(raw) > 32768:
        raise ValueError("Oversized release manifest")
    item = json.loads(raw)
    if (not isinstance(item, dict) or set(item) != {"version", "build", "digest", "notes"}
            or type(item["build"]) is not int or item["build"] < 1
            or not isinstance(item["version"], str)
            or not re.fullmatch(r"[0-9]+[.][0-9]+[.][0-9]+", item["version"])
            or not isinstance(item["digest"], str)
            or not re.fullmatch("sha256:[0-9a-f]{64}", item["digest"])
            or not isinstance(item["notes"], str)):
        raise ValueError("Invalid Mixtile AI Kit release")
    item["image"] = f"ghcr.io/{REPOSITORY}@" + item.pop("digest")
    return item


def configuration(args):
    cfg = read(ROOT / "host.json")
    if not cfg:
        if args.request:
            raise ValueError("Install from the checkout first.")
        cfg = dict(uid=int(os.getenv("SUDO_UID", "0")) or 65534,
                   gid=int(os.getenv("SUDO_GID", "0")) or 65534, port=args.port or 8088)
        if args.data_root:
            cfg["data_root"] = str(args.data_root)
    if args.data_root and str(args.data_root) != cfg.get("data_root"):
        raise ValueError("The data drive can only be selected on first install.")
    if args.port and args.port != cfg["port"]:
        raise ValueError("Change the port in the portal settings.")
    return {name: cfg[name] for name in ("uid", "gid", "port", "data_root") if name in cfg}


def setup(cfg):
    data = installer.data_directory(ROOT, cfg)
    (APP / "host").mkdir(parents=True, exist_ok=True)
    for name in ("install.sh", "host/manager.py", "host/installer.py"):
        atomic(APP / name, (SOURCE / name).read_bytes(), 0o755 if name.endswith(".sh") else 0o644)
    for ext in ("service", "path"):
        name = "mixtile-ai-update." + ext
        unit = (SOURCE / "host" / name).read_bytes()
        atomic(APP / "host" / name, unit, 0o644)
        atomic(Path("/etc/systemd/system") / name, unit, 0o644)
    for directory in (ROOT / "inbox", data):
        if directory.is_symlink():
            raise ValueError("Unsafe host directory")
        directory.mkdir(mode=0o700, exist_ok=True)
        os.chown(directory, cfg["uid"], cfg["gid"], follow_symlinks=False)
    atomic(ROOT / "host.json", json.dumps(cfg).encode())
    subprocess.run(["systemctl", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "enable", "--now", "mixtile-ai-update.path"], check=True)
    atomic(ROOT / "public/watcher", b"ready\n", 0o644)


def consume(path):
    # Move into a root-only directory before checking or reading untrusted input.
    private = ROOT / "pending"
    try:
        path.rename(private)
        meta = private.lstat()
        if (not stat.S_ISREG(meta.st_mode) or meta.st_size > 512
                or abs(time.time() - meta.st_mtime) > 180):
            return None
        job = read(private)
        if job["action"] not in ("check", "install") or not re.fullmatch("[0-9a-f]{24}", job["id"]):
            return None
        fields = {"action", "id"}
        if job["action"] == "install":
            fields.add("build")
            if type(job["build"]) is not int:
                return None
        return job if set(job) == fields else None
    except (OSError, KeyError, TypeError, ValueError):
        return None
    finally:
        if private.is_dir() and not private.is_symlink():
            private.rename(ROOT / ("invalid-" + secrets.token_hex(6)))
        else:
            private.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Install or update Mixtile AI on an ARM64 board.")
    parser.add_argument("--request", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--check", action="store_true", help="Check the release without replacing the container")
    parser.add_argument("--port", type=int, help="Initial portal port (default 8088)")
    parser.add_argument("--data-root", type=Path, help="Store data under <mount>/mixtile-ai on first install")
    args = parser.parse_args()
    if args.request and (args.check or args.port or args.data_root):
        parser.error("A systemd request cannot override host configuration.")
    if args.port is not None and not 1 <= args.port <= 65535:
        parser.error("Invalid port")
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock = (ROOT / "operation.lock").open("a")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | (0 if args.request else fcntl.LOCK_NB))
    except BlockingIOError:
        raise SystemExit("Another update is in progress.")
    job = consume(ROOT / "inbox/request") if args.request else dict(
        action="check" if args.check else "install", id=secrets.token_hex(12))
    if not job:
        return
    public = ROOT / "public"
    public.mkdir(exist_ok=True)
    public.chmod(0o755)
    previous = read(ROOT / "installed.json")
    state = dict(id=job["id"], action=job["action"], current=previous.get("build", 0))

    def report(stage):
        state.update(stage=stage, time=int(time.time()))
        atomic(public / "state.json", json.dumps(state).encode(), 0o644)
        print(stage, flush=True)

    try:
        report("checking")
        cfg = configuration(args)
        target = release()
        build = target["build"]
        state.update(latest=build, notes=target["notes"], version=target["version"])
        print(f"Installed build {state['current']}, published build {build}")
        if build < state["current"] or (build == state["current"] and target["image"] != previous["image"]):
            raise ValueError("Refusing a downgrade or a changed build.")
        if job["action"] == "check":
            return report("current" if build == state["current"] else "available")
        if job.get("build", build) != build:
            return report("changed")
        if not args.request:
            setup(cfg)
        port = installer.deploy(ROOT, cfg, previous, target, report)
        atomic(ROOT / "installed.json", json.dumps(target).encode())
        stage = "current" if state["current"] == build else "installed"
        state["current"] = build
        report(stage)
        print(f"Open http://<board-ip>:{port}/")
    except installer.RolledBack as error:
        report("rolled_back")
        raise SystemExit(str(error)) from error
    except Exception as error:
        report("failed")
        raise SystemExit(str(error)) from error


if __name__ == "__main__":
    main()
