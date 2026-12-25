"""Measure model execution inside a request-local worker, never HTTP duration."""
import os
from pathlib import Path
from time import perf_counter_ns
from contextlib import contextmanager

LIB = Path(__file__).resolve().with_name("native") / "libinference_clock.so"


def enable(work, env):
    trace = Path(work).resolve() / "inference.trace"
    trace.touch(mode=0o600, exist_ok=False)
    env["AI_EXAMPLE_TRACE"] = str(trace)
    if LIB.is_file():
        env["LD_PRELOAD"] = " ".join(filter(None, (str(LIB), env.get("LD_PRELOAD"))))
    return trace


def read(trace):
    totals = {}
    if trace.is_file():
        for row in trace.read_text().splitlines():
            name, _, value = row.partition(" ")
            if name in ("load", "run") and value.isdigit() and len(value) <= 16:
                totals[name] = totals.get(name, 0) + int(value)
    return {key: round(totals[k] / 1e6, 3) for k, key in
            (("run", "inference_ms"), ("load", "load_ms")) if totals.get(k)}


@contextmanager
def measure(kind="run"):
    """For Python runtimes whose methods do not call a linked RKNN symbol."""
    trace = os.environ.get("AI_EXAMPLE_TRACE")
    if not trace:
        yield
        return
    start = perf_counter_ns()
    yield
    ns = perf_counter_ns() - start
    with open(trace, "a", encoding="ascii") as out:
        out.write(f"{kind} {ns}\n")
