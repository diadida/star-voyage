"""OpenCV Zoo models, hand landmarks and gesture recognition."""
import base64
from collections import deque
import hashlib
from http.client import HTTPException
import math
import os
from pathlib import Path
import secrets
import sys
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

try:
    import cv2
    import numpy as np
except ImportError:
    sys.exit('缺少 OpenCV。请执行：python -m pip install opencv-python')


HERE = Path(__file__).resolve().parent
CACHE = Path(os.environ.get('LOCALAPPDATA', Path.home() / '.cache')) / 'StarAtlas' / 'models'
# OpenCV Zoo public ONNX checkpoints, with exact sizes and SHA-256 checked on load.
MODELS = (
    ('palm_detection_mediapipe', 'palm_detection_mediapipe_2023feb.onnx', 3905734,
     '78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c'),
    ('handpose_estimation_mediapipe', 'handpose_estimation_mediapipe_2023feb.onnx', 4099621,
     'db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c'),
)
FINGER_CHAINS = ((0, 1, 2, 3, 4), (0, 5, 6, 7, 8), (5, 9, 10, 11, 12),
                 (9, 13, 14, 15, 16), (13, 17, 18, 19, 20), (0, 17))
PINCH_CLOSED, PINCH_OPEN = .25, 1.42


def model_file(spec):
    folder, name, size, digest = spec
    dst = CACHE / name

    def valid(data):
        return len(data) == size and hashlib.sha256(data).hexdigest() == digest

    bundled = HERE / 'assets' / 'models' / name
    if bundled.is_file() and valid(bundled.read_bytes()):
        return bundled
    if dst.is_file() and valid(dst.read_bytes()):
        return dst
    CACHE.mkdir(parents=True, exist_ok=True)
    endpoints = [
        f'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/{folder}/{name}',
        f'https://huggingface.co/opencv/{folder}/resolve/main/{name}',
    ]
    errors = []
    for source in endpoints:
        try:
            request = Request(source, headers={'User-Agent': 'StarAtlas/1.0'})
            with urlopen(request, timeout=12) as response:
                data = response.read(size + 1)
            if not valid(data):
                raise ValueError('下载内容的校验不匹配')
            partial = dst.with_suffix(f'.{secrets.token_hex(5)}.tmp')
            try:
                partial.write_bytes(data)
                os.replace(partial, dst)
            finally:
                partial.unlink(missing_ok=True)
            return dst
        except (OSError, ValueError, HTTPException) as error:
            errors.append(f'{urlsplit(source).hostname}: {error}')
    raise OSError('无法取得 OpenCV Zoo 模型：' + '; '.join(errors))


def open_network(model_path):
    # Reading a byte buffer avoids path encoding issues on Windows.
    binary = np.frombuffer(model_path.read_bytes(), dtype=np.uint8)
    net = cv2.dnn.readNetFromONNX(binary)
    net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
    net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)
    return net


def rgb_tensor(image):
    return (cv2.cvtColor(image, cv2.COLOR_BGR2RGB).astype(np.float32) / 255)[None, ...]


class OpenCVHands:
    """Both models run in OpenCV DNN. The exported ONNX networks take NHWC tensors."""

    def __init__(self, palm_path, pose_path):
        self.palm_net = open_network(palm_path)
        self.pose_net = open_network(pose_path)
        self.palm_outputs = self.palm_net.getUnconnectedOutLayersNames()
        self.pose_outputs = self.pose_net.getUnconnectedOutLayersNames()
        # Palm model predictions: two anchors per cell at 24×24, six at 12×12.
        self.anchors = np.array([(x, y) for grid, copies in ((24, 2), (12, 6))
                                 for y in (np.arange(grid) + .5) / grid
                                 for x in (np.arange(grid) + .5) / grid
                                 for _ in range(copies)], dtype=np.float32)

    def palm_candidates(self, frame):
        h, w = frame.shape[:2]
        scale = 192 / max(w, h)
        sw, sh = max(1, round(w * scale)), max(1, round(h * scale))
        small = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
        x0, y0 = (192 - sw) // 2, (192 - sh) // 2
        square = cv2.copyMakeBorder(small, y0, 192 - sh - y0, x0, 192 - sw - x0, cv2.BORDER_CONSTANT)
        self.palm_net.setInput(rgb_tensor(square))
        output = self.palm_net.forward(self.palm_outputs)
        loc = next(t for t in output if t.shape[-1] == 18)[0]
        logits = next(t for t in output if t.shape[-1] == 1).ravel()
        scores = 1 / (1 + np.exp(-np.clip(logits, -50, 50)))
        viable = np.flatnonzero(scores >= .52)
        if not len(viable):
            return []
        viable = viable[np.argsort(scores[viable])[-64:]]
        loc = loc[viable]
        anchors_px = self.anchors[viable] * 192 - np.array([x0, y0], dtype=np.float32)
        centers = (loc[:, :2] + anchors_px) / scale
        wh = np.maximum(loc[:, 2:4] / scale, 1)
        boxes = np.c_[centers - wh / 2, wh]
        keep = cv2.dnn.NMSBoxes(boxes.tolist(), scores[viable].tolist(), .52, .3)
        keep = np.asarray(keep, dtype=int).ravel()
        keep = sorted(keep, key=lambda i: scores[viable[i]], reverse=True)[:3]
        return [(loc[i, 4:].reshape(7, 2) + anchors_px[i]) / scale for i in keep]

    def keypoints(self, frame, palm):
        wrist, middle = palm[[0, 2]]
        angle = 90 + math.degrees(math.atan2(middle[1] - wrist[1], middle[0] - wrist[0]))
        rotate = cv2.getRotationMatrix2D(tuple(map(float, wrist)), angle, 1.0)
        upright = cv2.transform(palm[None, ...], rotate)[0]
        low, high = upright.min(axis=0), upright.max(axis=0)
        extent = high - low
        side = float(max(extent)) * 3
        if side < 24:
            return None
        center = (low + high) / 2 - np.array([0, .40 * extent[1]])
        # Combine palm alignment and crop into one interpolation, even at a frame boundary.
        origin = center - side * .5
        crop = rotate * (224 / side)
        crop[:, 2] -= origin * (224 / side)
        patch = cv2.warpAffine(frame, crop, (224, 224), flags=cv2.INTER_LINEAR)
        self.pose_net.setInput(rgb_tensor(patch))
        landmark, confidence, _, _ = self.pose_net.forward(self.pose_outputs)
        if float(confidence.ravel()[0]) < .66:
            return None
        uv = landmark.reshape(21, 3)[:, :2].astype(np.float32, copy=True)
        if not np.isfinite(uv).all():
            return None
        return cv2.transform(uv[None, ...], cv2.invertAffineTransform(crop))[0]

    def infer(self, frame):
        for palm in self.palm_candidates(frame):
            points = self.keypoints(frame, palm)
            if points is not None:
                return points
        return None


def raised_thumb(points, palm, frame_size):
    """Check the thumb against the curled fingers in camera coordinates."""
    w, h = frame_size
    base, joint, tip = points[2:5]
    rise = base[1] - tip[1]
    # Use palm units for distance and ignore horizontal handedness.
    return bool(0 <= tip[0] < w and 0 <= tip[1] < h
                and tip[1] < joint[1] < base[1]
                and rise > .48 * palm and rise > 1.2 * abs(tip[0] - base[0])
                and points[5:, 1].min() - tip[1] > .28 * palm)


class GestureReader:
    """Translate 21 landmarks into hand poses and horizontal motion."""

    def __init__(self):
        self.trail = deque()
        self.still = None
        self.pinched_since = None
        self.pinch_ready = False
        self.swipe_ready = True
        self.lock = 0.0
        self.seen = -math.inf

    def read(self, points, frame_size, now):
        if points is None:
            if now - self.seen > .24:
                self.trail.clear()
                self.still = self.pinched_since = None
                self.pinch_ready = False
            return None, None
        w, h = frame_size

        def distance(i, j):
            return float(cv2.norm(points[i], points[j], cv2.NORM_L2))

        palm = max(distance(5, 17), .85 * distance(0, 9))
        if palm < .032 * h:
            return self.read(None, frame_size, now)
        self.seen = now
        ratio = distance(4, 8) / palm
        opening = float(np.clip((ratio - PINCH_CLOSED) / (PINCH_OPEN - PINCH_CLOSED), 0, 1))
        straight = 0
        extended_fingers = []
        for i in (5, 9, 13, 17):
            a, b = points[i] - points[i + 1], points[i + 3] - points[i + 1]
            norm = float(np.linalg.norm(a) * np.linalg.norm(b))
            extended = norm > 1e-5 and float(a @ b) / norm < -.58 and distance(0, i + 3) > .96 * distance(0, i + 1)
            extended_fingers.append(bool(extended))
            if extended:
                straight += 1
        spread = straight >= 3 and ratio > .55
        cx, cy = points[[0, 5, 9, 13, 17]].mean(axis=0)
        folded = sum(distance(0, i) / palm for i in (8, 12, 16, 20)) / 4
        thumbs_up = (straight == 0 and folded < 1.6 and ratio >= .65
                     and raised_thumb(points, palm, frame_size))
        signal = {'open': round(opening, 3), 'pinched': ratio < .52, 'sweeping': False,
                  'x': round(float(1 - cx / w), 4), 'y': round(float(cy / h), 4),
                  'pointer_x': round(float(1 - points[8, 0] / w), 4),
                  'pointer_y': round(float(points[8, 1] / h), 4),
                  'open_palm': spread, 'thumbs_up': thumbs_up,
                  'fist': not thumbs_up and straight == 0 and folded < 1.4,
                  'v_sign': extended_fingers[0] and extended_fingers[1] and not any(extended_fingers[2:]),
                  'extended': straight, 'ratio': round(ratio, 3)}
        if spread:
            x, y = 1.0 - cx / w, cy / h  # match the mirrored preview
            if self.trail and now - self.trail[-1][0] > .18:
                self.trail.clear()
            if self.trail and math.hypot(x - self.trail[-1][1], y - self.trail[-1][2]) < .018:
                if self.still is None:
                    self.still = now
            else:
                self.still = None
            if not self.swipe_ready and now >= self.lock and self.still is not None and now - self.still >= .165:
                self.swipe_ready = True
                self.trail.clear()
            self.trail.append((now, x, y))
            while now - self.trail[0][0] > .33:
                self.trail.popleft()
            start, x0, y0 = self.trail[0]
            dx, dy, elapsed = x - x0, y - y0, now - start
            ax, ay = abs(dx), abs(dy)
            signal['sweeping'] = bool(
                elapsed >= .045 and max(ax, ay) > .045 and max(ax, ay) / elapsed > .50
            )
            if self.swipe_ready and now >= self.lock and len(self.trail) >= 3 and elapsed >= .072:
                trail = list(self.trail)
                travel = sum(math.hypot(p[1] - q[1], p[2] - q[2]) for p, q in zip(trail, trail[1:]))
                event = None
                if ax >= .125 and ax > 1.55 * ay and ax / elapsed > .51 and ax >= .70 * travel:
                    event = 'right' if dx > 0 else 'left'
                if event:
                    self.lock = now + .50
                    self.swipe_ready = self.pinch_ready = False
                    self.trail.clear()
                    self.pinched_since = self.still = None
                    return signal, event
        else:
            self.trail.clear()
            self.still = None
            if now >= self.lock:
                self.swipe_ready = True

        if ratio >= .43:
            self.pinch_ready = True
            self.pinched_since = None
        elif ratio < .30 and self.pinch_ready and now >= self.lock:
            if self.pinched_since is None:
                self.pinched_since = now
            elif now - self.pinched_since >= .32:
                self.pinch_ready = False
                return signal, 'pinch'
        elif ratio >= .35:
            self.pinched_since = None
        return signal, None


def preview_jpeg(frame, points):
    width = 300
    h, w = frame.shape[:2]
    scale = width / w
    thumb = cv2.flip(cv2.resize(frame, (width, max(1, round(h * scale))), interpolation=cv2.INTER_AREA), 1)
    if points is not None:
        pixels = np.rint(points * scale).astype(int)
        pixels[:, 0] = width - 1 - pixels[:, 0]
        # Outline the bones so they remain legible over light and dark clothing.
        chains = [pixels[list(chain)].astype(np.int32) for chain in FINGER_CHAINS]
        cv2.polylines(thumb, chains, False, (39, 26, 17), 3, cv2.LINE_AA)
        cv2.polylines(thumb, chains, False, (255, 223, 142), 1, cv2.LINE_AA)
        for i, point in enumerate(pixels):
            cv2.circle(thumb, tuple(point), 2, (226, 244, 255), -1, cv2.LINE_AA)
        for i in (4, 8):
            center = tuple(pixels[i])
            cv2.circle(thumb, center, 6, (42, 30, 14), 2, cv2.LINE_AA)
            cv2.circle(thumb, center, 5, (94, 207, 255), 2, cv2.LINE_AA)
            cv2.circle(thumb, center, 2, (250, 253, 255), -1, cv2.LINE_AA)
    ok, jpeg = cv2.imencode('.jpg', thumb, [cv2.IMWRITE_JPEG_QUALITY, 77])
    return base64.b64encode(jpeg).decode('ascii') if ok else None
