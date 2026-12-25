"""Analyze up to four local or RTSP sources with MPP and RKNN."""

import ctypes as ct
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, closing
import json
import os
from pathlib import Path
from queue import SimpleQueue
import shutil
import signal
import subprocess
import sys
from threading import Event, Thread
import time

from example_worker import KIT, MODELS, RUNTIME, Graph, cv2, np
from pose import estimate_and_draw
from video_inputs import DEFAULT_SOURCES, PREVIEW_DEFAULTS, PREVIEW_IDLE_SECONDS, parse_video_inputs

sys.path.insert(0, str(KIT / "video"))
from analysis import AnalysisWorker
from video import Result, prefer_fast_cpus


MODEL_SIZE = 640
VIDEO_HEIGHT = 360


class RGBFrame:
    """Read the decoder's 16:9 output into a preallocated RKNN input."""

    def __init__(self):
        self.pixels = bytearray(bytes([114]) * (MODEL_SIZE * MODEL_SIZE * 3))
        self.pointer = ct.addressof(ct.c_ubyte.from_buffer(self.pixels))
        inset = (MODEL_SIZE - VIDEO_HEIGHT) // 2 * MODEL_SIZE * 3
        self.content = memoryview(self.pixels)[inset : inset + MODEL_SIZE * VIDEO_HEIGHT * 3]
        self.rgb = np.frombuffer(self.content, np.uint8).reshape(VIDEO_HEIGHT, MODEL_SIZE, 3)
        self.source = None

    def fill(self, source):
        if source.process.stdout.readinto(self.content) != len(self.content):
            raise EOFError(f"MPP decoder ended for camera {source.index}")
        self.source = source
        if source.reconnecting:
            source.reconnects += 1
            source.reconnecting = False
            source.error = None
        source.decoded += 1
        source.last_frame = time.monotonic()

    def close(self):
        pass  # The frame owns only Python-managed memory.


class DetectorPool:
    def __init__(self, input_count, cleanup):
        self.lib = ct.CDLL(str(RUNTIME / "bin/video/libdetector-rgb.so"))
        self.lib.detector_create.argtypes = [ct.c_char_p, ct.c_int]
        self.lib.detector_create.restype = ct.c_void_p
        self.lib.detector_run_rgb.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_int, ct.c_int, ct.POINTER(Result)]
        self.lib.detector_run_rgb.restype = ct.c_int
        self.lib.detector_close.argtypes = [ct.c_void_p]
        self.lib.detector_close.restype = None
        self.available = SimpleQueue()
        model = os.fsencode(os.environ.get("APP_VIDEO_MODEL") or MODELS / "yolov5s-640-640.rknn")
        for core in (1, 2, 4)[:input_count]:
            handle = self.lib.detector_create(model, core)
            if not handle:
                raise RuntimeError(f"Could not load YOLOv5s on NPU core {core.bit_length() - 1}")
            cleanup.callback(self.lib.detector_close, handle)
            self.available.put(handle)

    def allocate_frame(self):
        return RGBFrame()

    def detect(self, frame):
        handle = self.available.get()
        result = Result()
        t0 = time.monotonic()
        try:
            status = self.lib.detector_run_rgb(
                handle, frame.pointer, MODEL_SIZE, VIDEO_HEIGHT, ct.byref(result)
            )
        finally:
            self.available.put(handle)
        if status != 0:
            raise RuntimeError(f"YOLOv5s inference failed ({status})")
        inference_ms = (time.monotonic() - t0) * 1000
        frame.source.update_tile(frame.rgb, result)
        return result, inference_ms


class OrderedDetector:
    def capture(self, source, stop):
        # Each in-flight frame owns its input buffer and RKNN context.
        # Retire results in capture order before reusing either resource.
        live = source.source_type == "rtsp"
        available = SimpleQueue()
        for graph in self.graphs:
            available.put(graph)

        def process(frame):
            graph = available.get()
            try:
                return self.detect(graph, frame)
            finally:
                available.put(graph)

        free = [RGBFrame() for _ in range(len(self.graphs) + (4 if live else 0))]
        running = deque()
        with ThreadPoolExecutor(max_workers=len(self.graphs)) as workers:
            while not stop.is_set():
                # Workers drain bursts independently of the blocking decoder
                # read. Never reuse an input buffer once inference has started.
                if live and not free and not running[0][1].done():
                    for index, (frame, pending) in enumerate(running):
                        if pending.cancel():
                            del running[index]
                            source.dropped += 1
                            free.append(frame)
                            break
                while running and (running[0][1].done() or not free):
                    frame, pending = running.popleft()
                    image, people = pending.result()
                    source.analyzed += 1
                    source.publish_tile(image, people)
                    free.append(frame)
                frame = free.pop()
                frame.fill(source)
                running.append((frame, workers.submit(process, frame)))


class PoseDetector(OrderedDetector):
    def __init__(self, cleanup):
        self.graphs = []
        for core_mask in (1, 2):
            graph = cleanup.enter_context(Graph(Path(os.environ.get("APP_VIDEO_MODEL") or MODELS / "yolov8n-pose_rk3588.rknn")))
            graph.lib.rknn_set_core_mask.argtypes = [ct.c_uint64, ct.c_int]
            if graph.lib.rknn_set_core_mask(graph.ctx, core_mask) != 0:
                raise RuntimeError("Could not assign the pose model to an NPU core")
            self.graphs.append(graph)

    @staticmethod
    def detect(graph, frame):
        image = cv2.cvtColor(frame.rgb, cv2.COLOR_RGB2BGR)
        people = estimate_and_draw(graph, image)
        return image, people


class CardDetector(OrderedDetector):
    def __init__(self, config, stream, kind, cleanup, stop):
        import rknn3_video
        self.pose = kind == "pose"
        self.draw = rknn3_video.draw
        devices = config["devices"]
        self.bus = devices[stream % len(devices)]
        first = 2 * (stream // len(devices))
        self.graphs = []
        for core in (first, first + 1):
            if stop.is_set():
                return
            self.graphs.append(rknn3_video.Graph(*config["paths"], self.bus, 1 << core, cleanup))

    def detect(self, graph, frame):
        return self.draw(graph, frame, self.pose)


def sample_path(source):
    if source in DEFAULT_SOURCES:
        return KIT / "videos" / source
    if source in PREVIEW_DEFAULTS["pose"]:
        return KIT / "pose/samples" / source
    return None


def decoder_command(source):
    scale = f"scale={MODEL_SIZE}:{VIDEO_HEIGHT}:flags=bilinear"
    path = sample_path(source)
    if path:
        options = ["-stream_loop", "-1", "-re", "-readrate_initial_burst", "0",
                   "-c:v", "h264_rkmpp", "-afbc", "off", "-i", str(path)]
    else:
        options = ["-probesize", "500000", "-analyzeduration", "500000", "-hwaccel", "rkmpp",
                   "-hwaccel_output_format", "nv12", "-afbc", "off", "-f", "mpegts", "-i", "pipe:0"]
    if source not in DEFAULT_SOURCES:
        scale += (":force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1"
                  f",pad={MODEL_SIZE}:{VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=0x727272")
    return [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
        *options,
        "-map", "0:v:0", "-an", "-sn", "-dn", "-filter_threads", "1",
        "-vf", f"{scale},format=rgb24",
        "-fps_mode", "passthrough", "-threads", "1", "-f", "rawvideo", "pipe:1",
    ]


def open_decoder(source, cleanup):
    common = dict(stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    media = None
    if sample_path(source) is None:
        # The native MPP decoder accepts the access units once they are remuxed as MPEG-TS.
        media = subprocess.Popen([
            "ffmpeg", "-nostdin", "-v", "error", "-rtsp_transport", "tcp", "-timeout", "5000000",
            "-allowed_media_types", "video", "-protocol_whitelist", "tcp,rtp",
            "-probesize", "500000", "-analyzeduration", "500000", "-i", source,
            "-map", "0:v:0", "-an", "-c:v", "copy", "-muxdelay", "0", "-f", "mpegts", "pipe:1",
        ], stdin=subprocess.DEVNULL, **common)
        cleanup.callback(media.stdout.close)
        cleanup.callback(close_decoder, media)
    decoder = subprocess.Popen(decoder_command(source), stdin=media.stdout if media else subprocess.DEVNULL, **common)
    if media:
        media.stdout.close()
    cleanup.callback(decoder.stdout.close)
    cleanup.callback(close_decoder, decoder)
    return decoder


def placeholder(message=""):
    tile = np.full((VIDEO_HEIGHT, MODEL_SIZE, 3), (29, 22, 16), np.uint8)
    if message:
        cv2.putText(tile, message, (24, 54), cv2.FONT_HERSHEY_SIMPLEX, .7, (212, 224, 230), 1, cv2.LINE_AA)
    return tile


class VideoInput:
    def __init__(self, index, source, pool, updated):
        self.index = index
        self.source_type = "sample" if sample_path(source) else "rtsp"
        self.source = source
        self.process = None
        self.reconnecting = False
        self.reconnects = 0
        self.attempts = 0
        self.dropped = 0
        self.pool = pool
        self.decoded = self.analyzed = 0
        self.people = 0
        self.tile = placeholder(f"Input {index}  /  Connecting")
        self.last_frame = time.monotonic()
        self.updated = updated
        self.error = None

    def update_tile(self, rgb, result):
        tile = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        people = [d.box for d in result.detections[:result.count] if d.name == b"person"]
        for box in people:
            cv2.rectangle(tile, (box.left, box.top), (box.right, box.bottom), (60, 240, 110), 2)
        self.publish_tile(tile, len(people))

    def publish_tile(self, tile, people):
        self.people = people
        cv2.rectangle(tile, (0, 0), (224, 31), (20, 31, 25), -1)
        cv2.putText(tile, f"Input {self.index}  /  {people} people", (8, 22),
                    cv2.FONT_HERSHEY_SIMPLEX, .58, (255, 255, 255), 1, cv2.LINE_AA)
        self.tile = tile
        self.updated.set()

    def publish(self, _media_time, _details):
        self.analyzed += 1

    def analyze(self, stop):
        if isinstance(self.pool, OrderedDetector):
            self.pool.capture(self, stop)
            return
        drop_offset = self.dropped
        with closing(AnalysisWorker(self.pool, self.publish)) as analyzer:
            while not stop.is_set():
                analyzer.submit(self, time.monotonic(), wait_for_space=self.source_type == "sample")
                self.dropped = drop_offset + analyzer.dropped

    def capture(self, stop):
        # Retry only the disconnected input. The decoder and RTSP relay must
        # both exit before another pair can be started for this camera.
        delay = 1
        while not stop.is_set():
            before = self.decoded
            try:
                with ExitStack() as cleanup:
                    self.last_frame = time.monotonic()
                    self.process = open_decoder(self.source, cleanup)
                    self.analyze(stop)
                return
            except (EOFError, OSError):
                if stop.is_set():
                    return
                if self.source_type != "rtsp":
                    self.error = "The sample could not be decoded."
                    self.tile = placeholder(f"Input {self.index}  /  Unavailable")
                    self.updated.set()
                    return
            except Exception:
                if not stop.is_set():
                    self.error = "This input could not be analyzed."
                    self.tile = placeholder(f"Input {self.index}  /  Analysis failed")
                    self.updated.set()
                return
            finally:
                self.process = None
            self.reconnecting = True
            self.error = "Waiting for the RTSP source."
            self.tile = placeholder(f"Input {self.index}  /  Reconnecting")
            self.updated.set()
            # All workers for the old connection have drained or stopped.
            self.dropped = self.decoded - self.analyzed
            if self.decoded > before:
                delay = 1
            if stop.wait(delay):
                return
            self.attempts += 1
            delay = min(delay * 2, 4)


def close_decoder(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def publish_stats(folder, inputs, current, previous, elapsed):
    rates = [((d - old_d) / elapsed, (a - old_a) / elapsed)
             for (d, a), (old_d, old_a) in zip(current, previous)]
    data = {
        "source_fps": round(sum(d for d, _ in rates), 1),
        "analysis_fps": round(sum(a for _, a in rates), 1),
        "streams": [
            {"input": source.index, "source_fps": round(d, 1), "analysis_fps": round(a, 1),
             "decoded_frames": decoded, "analyzed_frames": analyzed,
             "people": source.people, "device": getattr(source.pool, "bus", "rk3588"),
             "dropped_frames": source.dropped, "reconnecting": source.reconnecting,
             "reconnects": source.reconnects, "reconnect_attempts": source.attempts,
             "error": source.error}
            for source, (d, a), (decoded, analyzed) in zip(inputs, rates, current)
        ],
    }
    temporary = folder / "stats.tmp"
    temporary.write_text(json.dumps(data))
    temporary.replace(folder / "stats.json")


def preview(folder, inputs, stop, updated):
    previous = None
    last = time.monotonic()
    cols = min(2, len(inputs))
    rows = (len(inputs) + cols - 1) // cols
    mosaic = np.full((rows * VIDEO_HEIGHT, cols * MODEL_SIZE, 3), (29, 22, 16), np.uint8)
    tiles = [mosaic[y:y+VIDEO_HEIGHT, x:x+MODEL_SIZE]
             for y in range(0, mosaic.shape[0], VIDEO_HEIGHT)
             for x in range(0, mosaic.shape[1], MODEL_SIZE)]
    rendered = [None] * len(inputs)
    viewed = folder / "viewed"
    last_request = None
    temporary = folder / "next.jpg"
    updated.set()
    while not stop.is_set():
        # Frame arrivals wake the encoder. The timeout only services statistics
        # and the decoder watchdog when every camera is disconnected.
        updated.wait(timeout=max(0, last + 1 - time.monotonic()))
        updated.clear()
        request = viewed.stat()
        if time.time() - request.st_mtime >= PREVIEW_IDLE_SECONDS:
            break
        started = time.monotonic()
        # Keep only the latest tile from each input. Slow viewers never put
        # backpressure on capture or inference, or queue up JPEGs.
        if request.st_mtime_ns != last_request:
            dirty = False
            for i, source in enumerate(inputs):
                tile = source.tile
                if tile is not rendered[i]:
                    tiles[i][:] = tile
                    rendered[i] = tile
                    dirty = True
            if dirty:
                if not cv2.imwrite(str(temporary), mosaic, [cv2.IMWRITE_JPEG_QUALITY, 82]):
                    raise OSError("Could not write video preview")
                temporary.replace(folder / "frame.jpg")
                last_request = request.st_mtime_ns
        if started - last >= 1:
            for source in inputs:
                process = source.process
                if process and started - source.last_frame > 15 and process.poll() is None:
                    process.kill()
            current = [(source.decoded, source.analyzed) for source in inputs]
            if previous is not None:
                publish_stats(folder, inputs, current, previous, started - last)
            previous = current
            last = started


def main(folder, selected, kind):
    stop = Event()
    updated = Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    cv2.setNumThreads(1)
    # The SDK resolves COCO labels relative to this program's working directory.
    with ExitStack() as cleanup:
        card = json.loads(os.environ.get("RK1820_VIDEO", "null"))
        streams = [(i, s) for i, s in enumerate(selected, 1) if s is not None]
        if card:
            # Each input owns its contexts and cleanup order. Initialize independent
            # streams concurrently before starting their clocks.
            with ThreadPoolExecutor(max_workers=len(streams)) as loaders:
                tasks = [loaders.submit(CardDetector, card, i, kind,
                                        cleanup.enter_context(ExitStack()), stop)
                         for i in range(len(streams))]
                pools = [task.result() for task in tasks]
            if stop.is_set():
                return
        elif kind == "pose":
            pools = [PoseDetector(cleanup)]
        else:
            os.chdir(RUNTIME / "src/rknn_yolov5_demo")
            pools = [DetectorPool(len(streams), cleanup)] * len(streams)
        inputs = [VideoInput(index, source, pool, updated)
                  for (index, source), pool in zip(streams, pools)]
        threads = []
        try:
            prefer_fast_cpus()
            for source in inputs:
                thread = Thread(target=source.capture, args=(stop,))
                thread.start()
                threads.append(thread)
            preview(folder, inputs, stop, updated)
        finally:
            stop.set()
            for source in inputs:
                process = source.process
                if process is not None:
                    close_decoder(process)
            for thread in threads:
                thread.join()


if __name__ == "__main__":
    folder = Path(sys.argv[1]).resolve()
    kind = sys.argv[2] if len(sys.argv) > 2 else "video"
    defaults = PREVIEW_DEFAULTS[kind]
    selection = sys.stdin.read() if not sys.stdin.isatty() else ""
    selected = parse_video_inputs({"sources": json.loads(selection)}, defaults) if selection else defaults
    try:
        main(folder, selected, kind)
    finally:
        if folder.parent == RUNTIME and folder.name.startswith("video-preview-"):
            shutil.rmtree(folder, ignore_errors=True)
