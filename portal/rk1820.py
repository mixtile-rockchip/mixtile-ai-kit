"""PCIe RK1820 discovery and asynchronous telemetry."""
from pathlib import Path
import json
import os
import sys
import re
import subprocess
import threading
import time

if __package__:
    from . import rk1820_runtime as runtime
else:
    import rk1820_runtime as runtime


def prepare_host_load():
    """Expose just the host load counter in a privileged container with a private /run."""
    if not Path("/.dockerenv").is_file() or Path("/sys/kernel/debug/rknpu/load").is_file():
        return
    folder = Path("/run/host-npu")
    source, target = folder / "source", folder / "load"
    try:
        source.mkdir(mode=0o700, parents=True, exist_ok=True)
        if target.exists() and target.read_text().startswith("NPU load"):
            return
        target.touch()
        opts = dict(check=True, timeout=4, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["mount", "-t", "debugfs", "-o", "ro,nodev,noexec,nosuid", "debugfs", source], **opts)
        try:
            subprocess.run(["mount", "--bind", source / "rknpu/load", target], **opts)
        finally:
            subprocess.run(["umount", source], **opts)
    except (OSError, subprocess.SubprocessError):
        # Unprivileged deployments can supply the standard host counter instead.
        return


def slots(host=Path("/")):
    result = []
    for pci in (host / "sys/bus/pci/devices").glob("????:??:??.?"):
        try:
            if ((pci / "vendor").read_text().strip() == "0x1d87"
                    and (pci / "device").read_text().strip() == "0x182a"):
                result.append(pci.name)
        except OSError:
            continue
    return sorted(result)


def info(host, buses):
    devices = [host / "dev" / ("pcie-rkep-" + addr) for addr in buses]
    nodes = [node for node in devices if node.is_char_device()]
    usable = any(os.access(node, os.R_OK | os.W_OK) for node in nodes)
    return dict(driver_detected=bool(nodes), driver_version=None, device_count=len(buses),
                devfreq_detected=False, load_readable=runtime.ready(),
                frequency_readable=False, device_access="read_write_allowed" if usable else "denied",
                firmware_status="unconfirmed")


def parse_smi(text, buses):
    """Only count responsive RK1820 chips, identified by PCI address, once."""
    cards = {addr: dict(bus=addr, status="Unknown", percent=None) for addr in buses}
    header = None
    for line in text.splitlines():
        parts = [value.split() for value in line.strip().strip("|").split("|")]
        if len(parts) != 4 or len(parts[0]) != 2 or not all(parts):
            continue
        index, state = parts[0]
        if index.isdigit() and state in ("Online", "Offline"):
            header = (int(index), state, parts[1][0], parts[3][0])
            continue
        if header is None:
            continue
        position, mode, health, usage = header
        header = None
        addr = parts[1][0]
        if addr == "NA" and position < len(buses):
            addr = buses[position]
        if addr not in cards:
            continue
        card = cards[addr]
        if mode == "Offline":
            card.update(status="Offline")
        elif state != "RK1820" or health == "NA" or parts[1][0] == "NA":
            card.update(status="No response")
        else:
            card.update(status="Online", health=health)
            if usage.isdigit() and 0 <= int(usage) <= 100:
                card["percent"] = int(usage)
            if parts[2][0].isdigit():
                card["temperature_c"] = int(parts[2][0])
            mem = re.fullmatch(r"(\d+)\s*/\s*(\d+)", " ".join(parts[3]))
            if mem and 0 <= int(mem[1]) <= int(mem[2]) and 0 < int(mem[2]) <= 2560:
                card.update(used_mib=int(mem[1]), total_mib=int(mem[2]))
    return summarize(list(cards.values()))


def summarize(values):
    loads = [c["percent"] for c in values if c["percent"] is not None]
    known = any(c["status"] != "Unknown" for c in values)
    online = sum(c["status"] == "Online" for c in values) if known else None
    return dict(online=online, total=len(values), devices=values, node="PCIe", frequency_hz=None,
                cores=[], percent=round(sum(loads) / len(loads), 1) if loads else None)



# Keep the native calls in a short-lived process. An unresponsive PCIe card
# must not block portal requests or CPU/network monitoring.
def _read_memory(bus):
    import ctypes as ct
    # rknn3_api.h (RKNN3 1.2) on Linux aarch64.
    class Node(ct.Structure):
        _fields_ = [("total", ct.c_uint64), ("free", ct.c_uint64)]

    class Memory(ct.Structure):
        _fields_ = [("node_num", ct.c_uint32), ("sys_total", ct.c_uint64),
                    ("sys_free", ct.c_uint64), ("nodes", Node * 128)]

    class Init(ct.Structure):
        _fields_ = [("device_id", ct.c_char_p), ("reserved", ct.c_uint8 * 128)]

    lib = ct.CDLL("librknn3_api.so")
    ctx = ct.c_uint64()
    params = Init(bus.encode("ascii"))
    if lib.rknn3_init(ct.byref(ctx), ct.byref(params)):
        return []
    try:
        memory = Memory()
        query_device_mem_info = 12
        if lib.rknn3_query(ctx, query_device_mem_info, ct.byref(memory), ct.sizeof(memory)):
            return []
        if not 0 < memory.node_num <= len(memory.nodes):
            return []
        return [dict(total_mib=round(m.total / 2**20, 1), used_mib=round((m.total - m.free) / 2**20, 1))
                for m in memory.nodes[:memory.node_num] if m.total and m.total >= m.free]
    finally:
        lib.rknn3_destroy(ctx)


def _output(args, timeout=4, env=None):
    try:
        return subprocess.run(args, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              text=True, errors="replace", timeout=timeout).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def board_details(text):
    result = {}
    for section in re.split(r"^\s*Device ID\s*:", text, flags=re.M):
        fields = dict((key.strip(), val.strip()) for line in section.splitlines()
                      if ":" in line for key, val in [line.split(":", 1)])
        addr = fields.get("PCIe Bus Info")
        chip = fields.get("Chip CPUID", "")
        if addr and fields.get("Firmware Version") != "NA" and re.fullmatch(r"[a-fA-F0-9]{8,64}", chip):
            result[addr] = dict(identifier=chip[-8:].upper(), firmware=fields.get("Firmware Version"))
    return result


_latest = None
_memory = {}
_resample = threading.Event()


def refresh():
    _resample.set()


def _poll_memory(stop):
    while not stop.is_set():
        if not runtime.ready():
            stop.wait(6)
            continue
        for bus in slots():
            if stop.is_set():
                return
            out = _output([sys.executable, __file__, bus], timeout=6, env=runtime.environment())
            for line in out.splitlines():
                if line.startswith("CORE_MEMORY "):
                    try:
                        nodes = json.loads(line[12:])
                    except ValueError:
                        continue
                    if nodes:
                        _memory[bus] = (time.monotonic(), nodes)
        stop.wait(6)


def apply_memory(device, sample, now):
    # SMI can time out when another monitor is querying the same card.
    # A successful RKNN3 memory query is independent proof of responsiveness.
    if not sample or device["status"] == "Offline":
        return
    sampled, nodes = sample
    if nodes and now - sampled < 18:
        device.update(status="Online", core_memory=nodes)


def _sample(stop):
    global _latest
    details = {}
    while not stop.is_set():
        _resample.clear()
        buses = slots()
        if not runtime.ready():
            _latest = (time.monotonic(), parse_smi("", buses))
            _resample.wait(4)
            continue
        env = runtime.environment()
        for removed in details.keys() - set(buses):
            del details[removed]
            _memory.pop(removed, None)
        if set(buses) - details.keys() or any(x.get("firmware") in (None, "NA") for x in details.values()):
            details.update(board_details(_output(["rknn-smi", "info", "-t", "board"], env=env)))
        reading = parse_smi(_output(["rknn-smi", "info"], env=env), buses)
        if any(d["status"] == "No response" for d in reading["devices"]):
            retry = parse_smi(_output(["rknn-smi", "info"], env=env), buses)
            for device, other in zip(reading["devices"], retry["devices"]):
                if device["status"] != "Online" and other["status"] == "Online":
                    device.update(other)
        for device in reading["devices"]:
            bus = device["bus"]
            device.update(details.get(bus, {}))
            apply_memory(device, _memory.get(bus), time.monotonic())
        _latest = (time.monotonic(), summarize(reading["devices"]))
        _resample.wait(4)


def start(stop):
    for name, job in (("monitor", _sample), ("memory", _poll_memory)):
        threading.Thread(target=job, args=(stop,), daemon=True, name="rk1820-" + name).start()


def stats():
    latest = _latest
    if latest and time.monotonic() - latest[0] < 10:
        return latest[1]
    return parse_smi("", slots())


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] in slots():
        print("CORE_MEMORY " + json.dumps(_read_memory(sys.argv[1])), flush=True)
