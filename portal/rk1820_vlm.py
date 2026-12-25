"""Encode a Qwen3-VL image for resident chat or a single grounding query."""
import ast
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import time


def image_features(name, image, folder):
    model = name.removesuffix("-Instruct")
    width = {"Qwen3-VL-4B": 2560, "Qwen3-VL-2B": 2048}[model]
    graph = Path(os.environ["RK1820_VISION_DIR"]) / ("vision_" + model + ".rknn")
    rgb = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", image, "-vf",
                                   "scale=384:384:flags=bicubic,format=rgb24", "-frames:v", "1",
                                   "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], timeout=15)
    if len(rgb) != 384 * 384 * 3:
        raise ValueError("Unexpected image size.")
    # The native card tool takes NCHW uint8 pixels in NumPy v1 format.
    desc = repr(dict(descr="|u1", fortran_order=False, shape=(1, 3, 384, 384)))
    header = (desc + " " * (-(11 + len(desc)) % 64) + "\n").encode()
    pixels = b"".join(rgb[i::3] for i in range(3))
    (folder / "pixels.npy").write_bytes(b"\x93NUMPY\x01\0" + struct.pack("<H", len(header)) + header + pixels)
    subprocess.run(["rknn3_model_test", graph, graph.with_suffix(".weight"), "0xff", "pixels.npy"],
                   cwd=folder, check=True, stdout=subprocess.DEVNULL, timeout=90)
    for i in range(4):
        buf = (folder / f"rt_output{i}.npy").read_bytes()
        if buf[:8] != b"\x93NUMPY\x01\0":
            raise ValueError("Invalid vision output.")
        stop = 10 + int.from_bytes(buf[8:10], "little")
        meta = ast.literal_eval(buf[10:stop].decode().strip())
        values = buf[stop:]
        if meta["descr"] == "<f4":
            values = struct.pack(f"<{144 * width}e", *memoryview(values).cast("f"))
        elif meta["descr"] != "<f2":
            raise ValueError("Unsupported feature type.")
        if math.prod(meta["shape"]) != 144 * width or meta["fortran_order"] or len(values) != 288 * width:
            raise ValueError("Unexpected feature dimensions.")
        (folder / f"image{i}.bin").write_bytes(values)


def main(name, image, work, *query):
    folder = Path(work)
    image_features(name, image, folder)
    if query:
        prompt, *command = query
        answer = folder / "answer.txt"
        env = dict(os.environ, IMAGE_FEATURE_DIR=work, RK1820_ANSWER=str(answer), QWEN_VL="1", RK1820_GRID="1")
        text = f"<|im_start|>user\n<image> {prompt}<|im_end|>\n<|im_start|>assistant\n"
        started = time.monotonic()
        subprocess.run([*command, "--prompt", text], env=env, cwd=folder,
                       check=True, stdout=subprocess.DEVNULL, timeout=165)
        print(f"Process time including model loading {time.monotonic() - started:.2f} s")
        print(answer.read_text().strip())


if __name__ == "__main__":
    main(*sys.argv[1:])
