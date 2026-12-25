"""Single-use Python audio runner. No HTTP handler or SDK secrets in this process."""
import ctypes as c
import errno
import os
import resource
import struct
import sys
import time

import numpy as np
import onnxruntime as ort


def isolate():
    # The installer starts the portal as the board user. Block all new file
    # opens after reading the hook and weights, even without chroot privileges.
    lib = c.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = c.c_void_p
    ctx = c.c_void_p(lib.seccomp_init(0x50000 | errno.EPERM))
    if not ctx.value:
        raise RuntimeError("seccomp unavailable")
    allow = 0x7fff0000
    calls = """
        read write close pread64 lseek newfstatat fstat statx getdents64
        getcwd fcntl
        brk mmap mprotect munmap mremap madvise futex set_robust_list rseq
        getrandom getpid gettid getuid geteuid getgid getegid uname sysinfo
        clock_gettime clock_nanosleep gettimeofday getrusage times
        rt_sigaction rt_sigprocmask rt_sigreturn sigaltstack sched_yield
        sched_getaffinity getcpu exit exit_group restart_syscall
    """
    for name in calls.split():
        nr = lib.seccomp_syscall_resolve_name(name.encode())
        if nr >= 0 and lib.seccomp_rule_add(ctx, allow, nr, 0):
            raise RuntimeError(name)
    # glibc tries clone3 first. Only allow creation of threads in this process.
    class Filter(c.Structure):
        _fields_ = [("arg", c.c_uint), ("op", c.c_int), ("mask", c.c_uint64), ("value", c.c_uint64)]
    if lib.seccomp_rule_add(ctx, 0x50000 | errno.ENOSYS, lib.seccomp_syscall_resolve_name(b"clone3"), 0):
        raise RuntimeError("clone3")
    # CLONE_THREAD must be set and no new namespaces may be requested.
    if lib.seccomp_rule_add_array(ctx, allow, lib.seccomp_syscall_resolve_name(b"clone"), 1,
                                  c.byref(Filter(0, 7, 0x7e030000, 0x10000))):
        raise RuntimeError("clone")
    for kind, limit in ((resource.RLIMIT_CORE, 0), (resource.RLIMIT_CPU, 120),
                        (resource.RLIMIT_FSIZE, 8 << 20), (resource.RLIMIT_AS, 1750 << 20),
                        (resource.RLIMIT_NPROC, 24), (resource.RLIMIT_NOFILE, 48)):
        resource.setrlimit(kind, (limit, limit))
    os.chdir("/")
    if os.geteuid() == 0:
        os.setgroups([])
        os.setgid(65534)
        os.setuid(65534)
    if c.CDLL(None).prctl(38, 1, 0, 0, 0) or lib.seccomp_load(ctx):
        raise RuntimeError("sandbox unavailable")
    lib.seccomp_release(ctx)


def main():
    audio = np.frombuffer(sys.stdin.buffer.read(), dtype="<f4")
    # Leave stdout exclusively for framed PCM, including when a hook uses print().
    output = sys.stdout.buffer
    sys.stdout = sys.stderr
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 3
    opts.inter_op_num_threads = 1
    opts.enable_cpu_mem_arena = False
    opts.log_severity_level = 3
    # Warm up numpy's lazy imports while only trusted code is running.
    np.pad(audio[:1], (0, 1))
    with open(os.path.join(sys.argv[1], "run.py"), "rb") as source:
        hook = source.read()
    with open(os.path.join(sys.argv[1], "model.onnx"), "rb") as source:
        weights = source.read()
    isolate()
    scope = {"__name__": "runner", "__file__": "/run.py"}
    exec(compile(hook, "/run.py", "exec"), scope)
    start = time.monotonic()
    model = ort.InferenceSession(weights, opts, providers=["CPUExecutionProvider"])
    ready = time.monotonic()
    tracks = np.asarray(scope["run"](audio, model), dtype="<f4")
    elapsed = time.monotonic() - ready
    if tracks.shape != (len(audio), int(sys.argv[2])) or not np.isfinite(tracks).all():
        raise ValueError("Invalid track output")
    output.write(struct.pack("<dd", (ready-start)*1000, elapsed*1000))
    output.write((np.clip(tracks.T, -1, 1) * 32767).astype("<i2").tobytes())
    output.flush()


if __name__ == "__main__":
    main()
