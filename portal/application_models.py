"""Per-request model selection. Never accept a client file path or change a deployment."""
from dataclasses import dataclass
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from threading import Lock
import time

from app_runtime import available_kib, request_worker, worker_env
from custom_classifiers import ClassifierError, validated_artifact
from hub_downloads import entries
from model_catalog import wrong_board
from sdk_inference import validate_image

APPS = ('chat', 'image-detection', 'classification', 'video')
TEMPLATES = {'yolov5': 'video', 'yolo26': 'image-detection', 'yolo26_raw': 'image-detection',
             'mobilenetv2': 'classification'}
INSTRUCT = '6410e916c6f0820826d52fe1f43053de3680760a719e646d6aca4182bb14ee7d'
_probe_lock = Lock()


@dataclass(frozen=True)
class Model:
    path: Path
    key: str
    name: str
    source: str
    precision: str = ''
    origin: str = ''

    def public(self):
        row = dict(id=self.key, name=self.name, source=self.source, precision=self.precision)
        if self.source == 'converted':
            row['job'] = self.path.parent.name
        return row


def _worker(root, action, path, *, prompt=None, image=None, cancel=None):
    with tempfile.TemporaryDirectory(prefix='app-model-') as folder:
        result = Path(folder)/'result.json'
        cmd = [str(root/'venvs/rknn-toolkit2/bin/python'), str(root/'application_worker.py'),
               action, str(path), str(result)]
        if image is not None:
            cmd.append(str(image))
        try:
            import inference_clock
            env = worker_env(root, action)
            if action in ('classification', 'image-detection'):
                trace = inference_clock.enable(Path(folder), env)
            status = request_worker(cmd, json.dumps(prompt), env,
                                    timeout=90 if action == 'chat' else 30, cancel=cancel)
            if cancel and cancel.is_set():
                raise ValueError('Request cancelled.')
            if not status:
                output = json.loads(result.read_text())
                if action in ('classification', 'image-detection'):
                    return output, inference_clock.read(trace)
                return output
        except (OSError, subprocess.SubprocessError):
            pass
        raise ValueError('Cannot run this model on RK3588. Select another model or the default.')


def identity(path):
    st = path.stat()
    return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns


@lru_cache(maxsize=128)
def _probe(root, path, fingerprint):
    try:
        app = _worker(root, 'probe', path)
        # Matching tensor dimensions alone do not establish preprocessing or
        # label compatibility. Check the same sample users see, once per artifact.
        if app in ('classification', 'image-detection'):
            mobile = app == 'classification'
            sample = root/'web/assets/demos'/('chelsea.jpg' if mobile else 'bus.jpg')
            predictions, _ = _worker(root, app, path, image=sample)
            expected = {281, 282, 283, 284, 285} if mobile else {5}
            if not any(row['class_id'] in expected for row in predictions[:5]):
                return None
        return app
    except ValueError:
        return None


@lru_cache(maxsize=128)
def _verified(folder, fingerprint, report_id, archive_id):
    return validated_artifact(folder, json.loads((folder/'report.json').read_text()))[1]


def _converted(root, app, folder):
    if folder.is_symlink() or not re.fullmatch('[a-f0-9]{32}', folder.name):
        return
    job = json.loads((folder/'job.json').read_text())
    if job.get('status') != 'completed' or TEMPLATES.get(job.get('template')) != app:
        return
    if app == 'video' and job.get('precision') != 'int8':
        return
    report = folder/'report.json'
    data = json.loads(report.read_text())
    if (data.get('target') != 'rk3588' or data.get('template') != job['template']
            or data['validation']['npu']['status'] != 'passed'):
        return
    path = folder/'model.rknn'
    archive = None if data.get('model_sha256') else identity(folder/'project.zip')
    digest = _verified(folder, identity(path), identity(report), archive)
    name = Path(data['filename']).stem + '-' + data['precision'].lower() + '.rknn · ' + digest[:8]
    return Model(path, digest, name, 'converted', data['precision'].upper())


def _files(root, app):
    if app != 'chat':
        for folder in sorted((root/'conversion/jobs').glob('*')):
            try:
                item = _converted(root, app, folder)
                if item:
                    yield item
            except (OSError, ValueError, KeyError, AttributeError, TypeError, ClassifierError):
                continue
    for row in entries(root):
        if wrong_board(row):
            continue
        origin = ' '.join([*row.get('keys', []), row.get('path', '')])
        yield Model(root/'models'/row['name'], row['sha256'], row['name'], 'download', origin=origin)
    for path in sorted((root/'official_models/downloads').glob('*')):
        if path.name != 'Qwen2.5-0.5B.rkllm':
            yield Model(path, '', path.name, 'download')
    if app == 'chat':
        path = root/'devkit-runtime/models/qwen2.5-0.5b-instruct.rkllm'
        yield Model(path, INSTRUCT, path.name, 'local')


@lru_cache(maxsize=128)
def _digest(path, fingerprint):
    from custom_classifiers import file_digest
    return file_digest(path)


def text_model(item):
    # Hub downloads often have the basename model.rkllm. Match the repository
    # and remote path too, rejecting vision, shards and other target boards.
    source = (item.origin + ' ' + item.path.name).lower()
    if re.search(r'vision|encoder|embed|rerank|audio|adapter|lora|shard|projector|[-_]vl|rk(?!3588)\d{4}', source):
        return False
    return bool(re.search(r'\bqwen(?:2(?:\.5)?[-_](?:0\.5|1\.5)|3[-_](?:0\.6|1\.7))b(?=[-_. /]|$)', source))


def choices(root, app):
    if (app not in APPS or os.getenv('AI_CENTER_UI_ONLY') == '1'
            or not (root/'devkit-runtime').is_dir()):
        return {}
    result = {}
    if app == 'image-detection':
        import vision_versions as versions
        if versions.ROOT.resolve() == root.resolve():
            for row in versions.catalog_deployments():
                if row['installed'] and row['checksum_verified'] and not row['active']:
                    key = row['version']
                    precision = 'FP16' if key == versions.FP else 'INT8'
                    result[key] = Model(versions.ARCHIVE, key, 'YOLO26s', 'installed', precision)
    for item in _files(root, app):
        path = item.path
        if path.suffix.lower() != ('.rkllm' if app == 'chat' else '.rknn'):
            continue
        try:
            if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root.resolve()):
                continue
            fp = identity(path)
            if app == 'chat':
                if not 100_000_000 < fp[2] <= 1_900_000_000:
                    continue
                if item.key != INSTRUCT and not text_model(item):
                    continue
                with path.open('rb') as stream:
                    if stream.read(4) != bytes.fromhex('daeeb336'):
                        continue
            else:
                if fp[2] > 150_000_000:
                    continue
                if item.source != 'converted':
                    pattern = {'image-detection': 'yolo26', 'video': 'yolov5', 'classification': 'mobilenetv2'}[app]
                    source = (item.origin + ' ' + path.name).lower()
                    if not re.search(r'(?<![a-z0-9])' + pattern, source):
                        continue
                    if re.search(r'rk(?!3588)\d{4}|[-_](seg|pose|obb|face|plate|depth|world)', source):
                        continue
                with _probe_lock:
                    if _probe(root, path, fp) != app:
                        continue
            key = item.key if item.source == 'converted' else _digest(path, fp)
            if item.key and item.key != key:
                continue
            result.setdefault(key, Model(path, key, item.name, item.source, item.precision))
        except (ValueError, OSError, ClassifierError):
            continue
    if app == 'chat':
        from model_packages import chat_models
        for info, folder in chat_models(root, "RK3588"):
            key = info["key"]
            result[key] = Model(folder / "model.rkllm", key, info["name"], "package")
    return result


def resolve(root, app, key):
    if isinstance(key, str) and re.fullmatch('[0-9a-f]{64}', key):
        item = choices(root, app).get(key)
        if item:
            return item
    raise ValueError('Model unavailable or incompatible. Refresh and select a compatible model.')


def chat(root, item, prompt):
    free = available_kib()
    if free is not None and free*1024 < item.path.stat().st_size + 600*1024**2:
        raise ValueError('Insufficient memory for the selected model.')
    return _worker(root, 'chat', item.path, prompt=prompt)


def infer(root, app, key, image, cancel=None):
    start = time.monotonic()
    item = resolve(root, app, key)
    if item.source == 'installed':
        import vision_versions
        return vision_versions.infer(image, image.name, item.key)
    validate_image(image)
    predictions, timing = _worker(root, app, item.path, image=image, cancel=cancel)
    result = dict(ok=True, predictions=predictions, model=item.name, version=item.key, **timing,
                  precision=item.precision or 'RKNN', request_ms=round((time.monotonic()-start)*1000, 1))
    if app == 'image-detection':
        result['detections'] = predictions
    return result
