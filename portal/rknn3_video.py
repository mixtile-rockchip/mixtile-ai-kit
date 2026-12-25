"""Persistent RKNN3 RGB inference on a selected PCIe accelerator."""
import ctypes as ct
import os
from functools import lru_cache

import numpy as np

U32, U64 = ct.c_uint32, ct.c_uint64


# ARM64 rknn3_api.h. Only the first field of the opaque memory handle is read.
class Device(ct.Structure):
    _fields_ = [("device_id", ct.c_char_p), ("reserved", ct.c_byte * 128)]


class Config(ct.Structure):
    _fields_ = [("priority", ct.c_int), ("timeout", U32), ("core_mask", U32),
                ("memory_flags", ct.c_byte * 3), ("reserved", ct.c_byte * 128)]


class Attribute(ct.Structure):
    _fields_ = [
        ("index", U32), ("name", ct.c_char * 256), ("ndim", U32), ("shape", U32 * 16),
        ("size", U64), ("nstride", U32), ("stride", U64 * 17), ("elements", U32),
        ("dtype", U32), ("layout", U32), ("quantization", U32),
        ("scale", ct.c_float), ("zero_point", ct.c_int), ("orig_ndim", U32),
        ("orig_shape", U32 * 16), ("orig_layout", U32), ("core", ct.c_int),
    ]


class Tensor(ct.Structure):
    _fields_ = [("memory", ct.POINTER(ct.c_void_p)), ("attr", ct.POINTER(Attribute))]

    def view(self):
        info = self.attr.contents
        dtype = np.dtype((np.float32, np.float16, np.int8, np.uint8)[info.dtype])
        shape = tuple(info.shape[:info.ndim])
        strides = None
        if info.nstride == info.ndim:
            strides = tuple(s * dtype.itemsize for s in info.stride[:info.ndim])
        buffer = (ct.c_byte * info.size).from_address(self.memory[0])
        return np.ndarray(shape, dtype=dtype, buffer=buffer, strides=strides)


@lru_cache(maxsize=1)
def api():
    lib = ct.CDLL("librknn3_api.so")
    ptr, path = ct.c_void_p, ct.c_char_p
    lib.rknn3_init.argtypes = [ct.POINTER(U64), ct.POINTER(Device)]
    lib.rknn3_load_model_from_path.argtypes = [U64, path, path]
    lib.rknn3_model_init.argtypes = [U64, ct.POINTER(Config)]
    lib.rknn3_query.argtypes = [U64, U32, ptr, U64]
    lib.rknn3_create_mem.argtypes = [U64, U64, ct.c_int, U32]
    lib.rknn3_create_mem.restype = ct.POINTER(ptr)
    lib.rknn3_mem_sync.argtypes = [U64, ptr, U32]
    lib.rknn3_run.argtypes = [U64, ct.POINTER(Tensor), U32, ct.POINTER(Tensor), U32]
    lib.rknn3_destroy_mem.argtypes = [U64, ptr]
    lib.rknn3_destroy.argtypes = [U64]
    return lib


def check(code):
    if code < 0:
        raise RuntimeError(f"RKNN3 video inference failed ({code})")


class Graph:
    """One context and reusable input/output buffers for the preview lifetime."""
    def __init__(self, graph, weight, bus, mask, cleanup):
        lib = self.lib = api()
        ctx = self.ctx = U64()
        self.device = Device(bus.encode())
        check(lib.rknn3_init(ct.byref(ctx), ct.byref(self.device)))
        cleanup.callback(lib.rknn3_destroy, ctx)
        check(lib.rknn3_load_model_from_path(ctx, os.fsencode(graph), os.fsencode(weight)))
        check(lib.rknn3_model_init(ctx, ct.byref(Config(core_mask=mask))))
        counts = (U32 * 2)()
        check(lib.rknn3_query(ctx, 0, counts, ct.sizeof(counts)))
        if counts[0] != 1 or not 1 <= counts[1] <= 12:
            raise ValueError("Unexpected RKNN3 video graph")

        def tensors(kind, count):
            array = (Tensor * count)()
            for i in range(count):
                info = Attribute(index=i)
                check(lib.rknn3_query(ctx, kind, ct.byref(info), ct.sizeof(info)))
                memory = lib.rknn3_create_mem(ctx, info.size, info.core, 1)
                if not memory:
                    raise MemoryError("Could not allocate RKNN3 tensors")
                cleanup.callback(lib.rknn3_destroy_mem, ctx, memory)
                array[i] = Tensor(memory, ct.pointer(info))
            return array

        self.inputs = tensors(1, 1)
        self.outputs = tensors(2, counts[1])
        self.rgb = self.inputs[0].view()[0]
        self.results = [t.view()[0] for t in self.outputs]

    def run(self, pixels):
        self.rgb[:] = pixels
        check(self.lib.rknn3_mem_sync(self.ctx, self.inputs[0].memory, 1))
        check(self.lib.rknn3_run(self.ctx, self.inputs, 1, self.outputs, len(self.outputs)))
        for output in self.outputs:
            check(self.lib.rknn3_mem_sync(self.ctx, output.memory, 2))
        return self.results


def people(graph, pixels, pose):
    """Return person boxes or COCO skeletons in the padded 640-square input."""
    output = graph.run(pixels)
    if len(output) == 1:
        # The v5/v6/v8 models already include class filtering and NMS.
        rows = output[0]
        return rows[(rows[:, 0] >= .35) & (rows[:, 1] == 0), 2:6].astype(np.int32)

    def unpack(index, values):
        attr = graph.outputs[index].attr.contents
        return (values.astype(np.float32) - attr.zero_point) * attr.scale

    # YOLO26's one-to-one heads store box distances, class logits and,
    # for pose, 17 triples of grid-relative x, y and visibility logits.
    found = []
    for i in range(0, len(output), 3 if pose else 2):
        scores = output[i + 1]
        stride = 640 // scores.shape[-1]
        y, x = np.nonzero(unpack(i + 1, scores[0]) >= -.62)  # sigmoid >= 0.35
        if not len(y):
            continue
        centers = np.stack((x, y), axis=1) + .5
        if pose:
            joints = unpack(i + 2, output[i + 2][:, y, x].T).reshape(-1, 17, 3)
            joints[:, :, :2] = (joints[:, :, :2] + centers[:, None, :]) * stride
            found.extend(joints)
        else:
            distances = unpack(i, output[i][:, y, x].T)
            corners = np.hstack((centers - distances[:, :2], centers + distances[:, 2:]))
            found.extend((corners[np.argmax(scores[:, y, x], axis=0) == 0] * stride).astype(np.int32))
    return found


def draw(graph, frame, pose):
    import cv2
    from pose import BONES

    rgb = np.frombuffer(frame.pixels, np.uint8).reshape(640, 640, 3)
    objects = people(graph, rgb, pose)
    tile = cv2.cvtColor(frame.rgb, cv2.COLOR_RGB2BGR)
    top = (640 - tile.shape[0]) // 2
    for item in objects:
        if pose:
            points = np.rint(item[:, :2]).astype(np.int32)
            points[:, 1] -= top
            visible = item[:, 2] >= 0
            for a, b in BONES:
                if visible[a] and visible[b]:
                    cv2.line(tile, points[a], points[b], (50, 230, 90), 2, cv2.LINE_AA)
            for point in points[visible]:
                cv2.circle(tile, point, 3, (20, 160, 255), -1)
        else:
            x1, y1, x2, y2 = map(int, item)
            cv2.rectangle(tile, (x1, y1 - top), (x2, y2 - top), (60, 240, 110), 2)
    return tile, len(objects)
