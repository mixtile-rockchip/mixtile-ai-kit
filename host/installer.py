"""Replace only the managed container. Keep project data outside the image."""
import grp
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from urllib.request import build_opener, ProxyHandler

NAME = "mixtile-ai"
OWNER = "com.mixtile.ai.managed"
OLD = NAME + "-previous"


class RolledBack(RuntimeError):
    pass


def docker(*args, check=True):
    return subprocess.run(["docker", "--host", "unix:///var/run/docker.sock", *args],
                          text=True, stdout=subprocess.PIPE, check=check).stdout.strip()


def inspect(name):
    return json.loads(docker("inspect", "--type=container", name))[0]


def healthy(port, build):
    api = f"http://127.0.0.1:{port}/api/health"
    client = build_opener(ProxyHandler({}))
    for attempt in range(45):
        try:
            with client.open(api, timeout=2) as reply:
                info = json.load(reply)
            if (info.get("ok") and info.get("instance") == NAME and info.get("build") == build
                    and info["readiness"]["state"] == "ready"):
                return True
        except (OSError, ValueError, KeyError):
            pass
        if attempt % 4 == 0 and not inspect(NAME)["State"]["Running"]:
            break
        time.sleep(1)
    return False


def pull(item):
    image = item["image"]
    docker("pull", "--platform", "linux/arm64", image)
    info = json.loads(docker("image", "inspect", image))[0]
    if (image not in (info.get("RepoDigests") or [])
            or (info["Os"], info["Architecture"]) != ("linux", "arm64")
            or f"MIXTILE_BUILD={item['build']}" not in info["Config"].get("Env", [])):
        raise RuntimeError("Unexpected image digest, platform or build.")


def check_previous(container, previous, data):
    cfg = container["Config"]
    if ((cfg.get("Labels") or {}).get(OWNER) != NAME or cfg["Image"] != previous.get("image")
            or not any(m["Type"] == "bind" and m["Destination"] == "/data" and m["Source"] == str(data)
                       and m["RW"] for m in container["Mounts"])):
        raise RuntimeError("Unexpected container or data mount. Leaving it untouched.")


def command(root, config, port):
    # Read the debugfs counter before dropping to the original user's UID.
    args = ["run", "-d", "--name", NAME, "--label", OWNER + "=" + NAME,
            "--platform", "linux/arm64", "--pull=never", "--restart=no",
            "--privileged", "--network=host", "--read-only", "--security-opt=no-new-privileges",
            "-v", "/dev:/dev", "-v", "/sys:/sys:ro", "--user", "0:" + str(config["gid"]),
            "--tmpfs", "/tmp:rw,nosuid,nodev,mode=1777"]
    for group in ("video", "render", "audio"):
        try:
            args.extend(["--group-add", str(grp.getgrnam(group).gr_gid)])
        except KeyError:
            pass
    for host, dest in (("data", "/data"), ("inbox", "/run/sdk-requests"), ("public", "/run/sdk-status")):
        args.extend(["--mount", f"type=bind,src={root/host},dst={dest}" + (",readonly" if host == "public" else "")])
    for key, value in dict(AI_CENTER_PORT=port, AI_CENTER_HOST="0.0.0.0", AI_CENTER_INSTANCE=NAME,
                           AI_CENTER_LIFECYCLE=1, AI_CENTER_OFFLINE=1, AI_CENTER_MODEL_NETWORK="manual").items():
        args.extend(["-e", f"{key}={value}"])
    return args + ["--entrypoint", "/bin/sh"]


ENTRY = """
if [ -r /sys/kernel/debug/rknpu/load ]; then
    exec 9</sys/kernel/debug/rknpu/load
    export AI_CENTER_NPU_LOAD=/proc/1/fd/9
fi
exec setpriv --reuid="$1" --keep-groups /usr/bin/python3 /opt/rk3588/start_portal.py
"""


def deploy(root, config, previous, target, report):
    board = Path("/proc/device-tree/compatible").read_bytes().split(b"\0")
    if not {b"rockchip,rk3568", b"rockchip,rk3588"}.intersection(board):
        raise RuntimeError("This release requires RK3568 or RK3588.")
    data = root / "data"
    if data.is_symlink() or not data.is_dir() or (previous and not (data / "project").is_dir()):
        raise RuntimeError("Missing persistent data directory.")
    network = data / "access/network"
    port = int(network.read_text().splitlines()[0]) if network.is_file() and not network.is_symlink() else config["port"]
    names = docker("ps", "-a", "--format", "{{.Names}}").splitlines()
    if OLD in names:
        raise RuntimeError("Found an interrupted upgrade. Inspect the previous container first.")
    current = inspect(NAME) if NAME in names else None
    if current:
        check_previous(current, previous, data)
        if not current["State"]["Running"]:
            docker("start", NAME)
        if not healthy(port, previous["build"]):
            raise RuntimeError("The current portal is not ready.")
        if previous["image"] == target["image"]:
            return port
    else:
        with socket.socket() as sock:
            sock.bind(("0.0.0.0", port))
    original = data.stat()
    report("downloading")
    pull(target)
    if not os.path.samestat(original, data.lstat()):
        raise RuntimeError("Persistent data directory changed during the pull.")
    args = command(root, config, port)
    report("installing")
    if current:
        if inspect(NAME)["Id"] != current["Id"]:
            raise RuntimeError("The container changed during the pull.")
        docker("rename", NAME, OLD)
        try:
            docker("stop", "-t", "20", OLD)
        except Exception:
            docker("rename", OLD, NAME)
            docker("start", NAME)
            raise
    try:
        docker(*args, target["image"], "-ec", ENTRY, "sh", str(config["uid"]))
        if not healthy(port, target["build"]):
            docker("logs", "--tail", "12", NAME, check=False)
            raise RuntimeError("New portal did not become ready.")
    except Exception as error:
        if NAME in docker("ps", "-a", "--format", "{{.Names}}").splitlines():
            candidate = inspect(NAME)
            check_previous(candidate, target, data)
            docker("rm", "-f", candidate["Id"])
        if current:
            docker("rename", OLD, NAME)
            docker("start", NAME)
            if healthy(port, previous["build"]):
                raise RolledBack("The previous container is ready again.") from error
        raise
    if current:
        docker("rm", OLD)
    return port
