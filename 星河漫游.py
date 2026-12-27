# -*- coding: utf-8 -*-
"""星河漫游：银河、三维行星与 OpenCV 本地手势控制。"""

import argparse
from http.server import ThreadingHTTPServer
import os
from pathlib import Path
import sys
import threading
import time
import webbrowser

from space_http import make_handler
from space_vision import MODELS, GestureReader, OpenCVHands, cv2, model_file, preview_jpeg


HERE = Path(__file__).resolve().parent


class CameraSession:
    def __init__(self, source):
        self.source = source
        self.lock = threading.Lock()
        self.stop_flag = threading.Event()
        self.thread = None
        self.engine = None
        self.owner = None
        self.last_ping = 0.0
        self.preview = False
        self.state = {'phase': 'off'}

    def start(self, owner):
        with self.lock:
            if self.thread and self.thread.is_alive():
                if self.owner == owner and not self.stop_flag.is_set():
                    return self.state
                return {'phase': 'error', 'message': '摄像头正在关闭或已在另一页开启，请稍后重试。'}
            self.owner = owner
            self.last_ping = time.monotonic()
            self.preview = False
            self.stop_flag = threading.Event()
            self.state = {'phase': 'loading', 'message': '正在准备 OpenCV 手部识别模型…'}
            self.thread = threading.Thread(target=self.run, daemon=True)
            self.thread.start()
            return self.state

    def stop(self, owner=None):
        with self.lock:
            if owner is None or self.owner == owner:
                self.stop_flag.set()
                self.state = {'phase': 'off'}

    def poll(self, owner, preview):
        with self.lock:
            if self.owner != owner:
                return {'phase': 'off'}
            self.last_ping = time.monotonic()
            self.preview = preview
            if not preview and 'preview' in self.state:
                return {k: v for k, v in self.state.items() if k != 'preview'}
            return self.state

    def state_is(self, **state):
        with self.lock:
            if not self.stop_flag.is_set():
                self.state = state

    def open_camera(self):
        cap = cv2.VideoCapture(self.source, cv2.CAP_DSHOW) if os.name == 'nt' and isinstance(self.source, int) else cv2.VideoCapture(self.source)
        if isinstance(self.source, int):
            if not cap.isOpened() and os.name == 'nt':
                cap.release()
                cap = cv2.VideoCapture(self.source)
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            cap.set(cv2.CAP_PROP_FPS, 24)
        return cap

    def run(self):
        cap = None
        step = 'model'
        try:
            if self.engine is None:
                self.engine = OpenCVHands(*(model_file(m) for m in MODELS))
            if self.stop_flag.is_set():
                return
            step = 'camera'
            self.state_is(phase='loading', message='正在打开摄像头…')
            cap = self.open_camera()
            if not cap.isOpened():
                raise OSError('VideoCapture could not open the input')
            reader = GestureReader()
            index = event_id = misses = 0
            event = None
            event_until = 0.0
            period = 1 / (min(25, max(12, cap.get(cv2.CAP_PROP_FPS) or 24)) if isinstance(self.source, str) else 23)
            while not self.stop_flag.is_set():
                t0 = time.monotonic()
                if t0 - self.last_ping > 18:
                    self.stop()
                    break
                ok, frame = cap.read()
                if not ok:
                    if isinstance(self.source, str) and cap.set(cv2.CAP_PROP_POS_FRAMES, 0):
                        reader = GestureReader()
                    misses += 1
                    if misses >= 16:
                        raise OSError('VideoCapture did not produce frames')
                    self.stop_flag.wait(.06)
                    continue
                misses = 0
                h, w = frame.shape[:2]
                points = self.engine.infer(frame)
                signal, detected = reader.read(points, (w, h), t0)
                if detected:
                    event_id += 1
                    event, event_until = detected, t0 + .42
                index += 1
                state = {'phase': 'on', 'frame': index, 'hand': signal, 'time': round(t0, 4),
                         'event': {'id': event_id, 'name': event} if t0 < event_until else None}
                if self.preview:
                    state['preview'] = preview_jpeg(frame, points)
                self.state_is(**state)
                self.stop_flag.wait(max(0, period - (time.monotonic() - t0)))
        except Exception as error:
            print(f'OpenCV ({step}): {error}', file=sys.stderr, flush=True)
            message = ('OpenCV 识别模型未能启动，请检查网络后重试。' if step == 'model' else
                       '摄像头不可用。检查连接或关闭占用摄像头的应用后重试。')
            self.state_is(phase='error', message=message)
        finally:
            if cap is not None:
                cap.release()


def serve(options):
    source = str(options.video.resolve()) if options.video else options.camera
    session = CameraSession(source)
    handler = make_handler(HERE, session)
    with ThreadingHTTPServer(('127.0.0.1', options.port), handler) as server:
        address = f'http://127.0.0.1:{server.server_port}/'
        print(f'星河漫游 · OpenCV {cv2.__version__} · {address}', flush=True)
        print('在网页右上角开启手势。按 Ctrl+C 退出。', flush=True)
        if not options.no_browser:
            webbrowser.open(address)
        try:
            server.serve_forever(poll_interval=.2)
        except KeyboardInterrupt:
            pass
        finally:
            session.stop()
            if session.thread:
                session.thread.join(timeout=1.2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=0, help='本地服务端口；默认自动选择')
    parser.add_argument('--camera', type=int, default=0, help='摄像头编号；默认 0')
    parser.add_argument('--no-browser', action='store_true', help='启动时不自动打开浏览器')
    parser.add_argument('--video', type=Path, help='用本地手部视频验证识别')
    args = parser.parse_args()
    if args.video and not args.video.is_file():
        parser.error('视频文件不存在')
    cv2.setNumThreads(min(4, os.cpu_count() or 1))
    serve(args)


if __name__ == '__main__':
    main()
