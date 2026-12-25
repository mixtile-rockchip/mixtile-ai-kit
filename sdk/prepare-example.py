#!/usr/bin/env python3
"""Choose the board-specific ResNet-50 export and prepare a packed RGB crop."""
import argparse
import hashlib
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
MODELS = {
    "rk3568": ("8033e2ff7f2c93e17e056afa2680b656234ae99d", 51983486,
               "307fa0a420efb5a72dbba6940366587fe2d2b6d6e3bce9d1826cab4dc91c9849"),
    "rk3588": ("006fe9736a7499d3b0efc0ac86c1b958f6841f69", 26695770,
               "879c821c0c13582da8ca24ed58d16b04f9dccd24a25787addaef0df33b033944"),
}


def model(chip, path):
    rev, size, checksum = MODELS[chip]
    if path.exists() and path.stat().st_size == size and hashlib.sha256(path.read_bytes()).hexdigest() == checksum:
        return
    url = (f"https://huggingface.co/Focalcrest/{chip.upper()}-Models/resolve/{rev}"
           "/vision/classification/resnet50-v2-7/resnet50-v2-7.rknn")
    print(f"Fetching {chip.upper()} ResNet-50 ({size / 1e6:.1f} MB)", flush=True)
    digest = hashlib.sha256()
    with NamedTemporaryFile(dir=path.parent, delete=False) as output:
        temp = Path(output.name)
        try:
            try:
                response = urlopen(url, timeout=15)
            except OSError:
                print("Trying the same pinned revision on hf-mirror.com", flush=True)
                response = urlopen(url.replace("https://huggingface.co/", "https://hf-mirror.com/"), timeout=60)
            with response as stream:
                while block := stream.read(1024 * 1024):
                    output.write(block)
                    digest.update(block)
                    if output.tell() > size:
                        raise ValueError("Model exceeds the expected size.")
            if output.tell() != size or digest.hexdigest() != checksum:
                raise ValueError("Model checksum mismatch.")
            output.flush()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--image", type=Path, default=ROOT / "runtime/examples/chelsea.jpg")
    opts = args.parse_args()
    board = Path("/proc/device-tree/compatible").read_bytes().split(b"\0")
    chip = next((k for k in MODELS if ("rockchip," + k).encode() in board), None)
    if not chip:
        args.error("Expected RK3568 or RK3588.")
    dest = ROOT / "models"
    dest.mkdir(exist_ok=True)
    with Image.open(opts.image) as image:
        rgb = ImageOps.exif_transpose(image).convert("RGB")
        ratio = 256 / min(rgb.size)
        rgb = rgb.resize(tuple(round(v * ratio) for v in rgb.size), getattr(Image, "Resampling", Image).BILINEAR)
        x, y = (rgb.width - 224) // 2, (rgb.height - 224) // 2
        pixels = rgb.crop((x, y, x + 224, y + 224)).tobytes()
    model(chip, dest / "resnet50.rknn")
    (dest / "crop.rgb").write_bytes(pixels)
    print(f"{chip.upper()} model verified. Input ready at models/crop.rgb")
