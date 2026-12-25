"""Initialize the persistent project and supervise the portal's own workers."""

import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
from time import monotonic

import sdk_operations as ops
from device_monitor import RKLLM_PORT, YOLO_PORT
from sdk_environment import WORKER_ASSETS, detect_soc
from sdk_models import ZOO


IMAGE = Path(__file__).resolve().parent
PROJECT = Path("/data/project")


def link(path, target):
    if target.exists() and not (path.exists() or path.is_symlink()):
        path.symlink_to(target)


def prepare_project():
    for name in ("models", "logs", "official_models/downloads", "exports"):
        (PROJECT / name).mkdir(parents=True, exist_ok=True)
    for name in ("web", "venvs", "devkit-runtime", "application_worker.py", "native_sdk", "official_model_zoo", "converter_worker.py", "reference_recipes.py", "converter_runner.cpp"):
        link(PROJECT / name, IMAGE / name)
    for name in ("yolo26", "mobilenet", "runtime-candidates"):
        link(PROJECT / "official_models" / name, IMAGE / "official_models" / name)


def check_port(host, port):
    with socket.socket() as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            listener.bind((host, port))
        except OSError as error:
            raise OSError(f"Unable to bind {host}:{port}: {error}") from error


def main():
    target = detect_soc()
    import rk1820
    os.environ["AI_CENTER_DETECTED_SOC"] = target or ""
    os.environ["AI_CENTER_PCIE"] = "rk1820" if rk1820.slots() else ""
    if target == "rk3588" and os.environ["AI_CENTER_PCIE"]:
        rk1820.prepare_host_load()
    if target in ("rk3568","rk3588") and os.getenv("AI_CENTER_UI_ONLY") != "1":
        import ctypes
        ctypes.CDLL(str(IMAGE / "devkit-runtime/lib/librknnrt.so"))
    # Ubuntu can deny /sys/firmware to docker-default. Only MPP in ffmpeg
    # needs the alternate read-only compatible property mounted by install.sh.
    compat = IMAGE / "compat-video"
    try:
        with open("/proc/device-tree/compatible", "rb") as device:
            device.read(1)
    except OSError:
        if ((compat/"mpp-compat.so").is_file() and (compat/"ffmpeg").is_file()
                and os.access("/run/rk3588/device-tree/compatible", os.R_OK)):
            os.environ["PATH"] = str(compat) + os.pathsep + os.environ.get("PATH", os.defpath)
    new_project = not (PROJECT / "exports").exists()
    prepare_project()
    from hub_downloads import entries
    entries(PROJECT, restore_copy=True)
    policy = PROJECT / "rkllm-memory.conf"
    if new_project and not policy.exists():
        with policy.open("x") as f:
            print("idle 45 initial-r2", file=f)
    workers, gateway = [], None

    def terminate(_signal, _context):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGINT, terminate)
    try:
        network=PROJECT.parent/"access/network"
        if network.is_file():
            os.environ["AI_CENTER_PORT"]=network.read_text().splitlines()[0]
        check_port(os.getenv("AI_CENTER_HOST", "0.0.0.0"), int(os.environ.get("AI_CENTER_PORT", "8088")))
        with (PROJECT / "deployment.json").open("w", encoding="utf-8") as status:
            json.dump({"mode": "offline" if os.environ.get("AI_CENTER_OFFLINE") == "1" else "online",
                       "target": target, "worker_count": sum(w.child is not None for w in workers)}, status)
        with ops.service_output(PROJECT, "gateway") as log:
            gateway = subprocess.Popen([sys.executable, str(IMAGE / "server.py")], cwd=PROJECT,
                                       stdout=log, stderr=subprocess.STDOUT,
                                       env={**os.environ, "AI_CENTER_REVISION": os.getenv("MIXTILE_REVISION", "local"), "AI_CENTER_ROOT": str(PROJECT)})
        while True:
            try:
                return gateway.wait(timeout=1)
            except subprocess.TimeoutExpired:
                for worker in workers:
                    worker.check()
    finally:
        children = [w.child for w in workers if w.child is not None]
        if gateway is not None:
            children.append(gateway)
        for process in reversed(children):
            if process.poll() is None:
                process.terminate()
        for process in reversed(children):
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        for name in ("yolo26_service", "rkllm_service"):
            (PROJECT / f"{name}.pid").unlink(missing_ok=True)


if __name__ == "__main__":
    sys.exit(main())
