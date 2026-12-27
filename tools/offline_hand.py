"""Test camera for the atlas. Supplies generated joint coordinates, never opens a device."""
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import 星河漫游 as app

def joints(x=.53, y=.44, pinch=False):
    """Return one 21-point hand in unmirrored camera coordinates."""
    pose = np.array([
        [22,151],[-12,123],[-34,98],[-54,72],[-69,48],
        [0,76],[0,51],[0,25],[0,0],
        [25,69],[27,38],[29,10],[31,-16],
        [48,75],[55,47],[61,23],[65,4],
        [68,88],[82,70],[91,53],[99,38]
    ],dtype=np.float32)
    if pinch:
        pose[1:5]=[[-10,116],[-33,90],[-37,60],[-17,43]]
        pose[6:9]=[[4,46],[0,31],[-13,39]]
    pose *= 1.42
    return pose + np.array([640*(1-x),480*y],dtype=np.float32)

class SimulatedInput:
    def isOpened(self):
        return True

    def read(self):
        return True, np.full((480,640,3),(44,27,16),dtype=np.uint8)

    def release(self):
        pass

    def infer(self,frame):
        return joints()

class OfflineSession(app.CameraSession):
    def __init__(self,source):
        super().__init__(source)
        self.engine=SimulatedInput()

    def open_camera(self):
        return self.engine

if __name__ == '__main__':
    # Run the actual models on a known negative frame before the positive simulated case.
    engine=app.OpenCVHands(*(app.model_file(spec) for spec in app.MODELS))
    if engine.infer(np.zeros((480,640,3),dtype=np.uint8)) is not None:
        raise RuntimeError('False detection on an empty input')
    app.CameraSession=OfflineSession
    app.serve(SimpleNamespace(video=None,camera=0,port=0,no_browser=True))
