"""Local synthetic camera for gesture-driven UI regression. No hardware camera."""
import sys
from pathlib import Path
from types import SimpleNamespace
import json
import time

ROOT=Path(__file__).resolve().parents[1]
PACKET=ROOT/'tools'/'.ui-hand-packet.json'
sys.path.insert(0, str(ROOT))
import 星河漫游 as backend

class MockCamera(backend.CameraSession):
    def run(self):
        frame=0;last_version=None;command=None;started=0
        while not self.stop_flag.is_set():
            frame+=1;now=time.monotonic();hand=None
            try:
                data=json.loads(PACKET.read_text(encoding='utf-8'))
                if data['version']!=last_version:
                    last_version=data['version'];command=data;started=now
            except (OSError,ValueError,KeyError):pass
            if command:
                elapsed=now-started
                if elapsed<2.0:
                    pinch=.45<elapsed<1.25
                    y=command['y']+command.get('dy',0)*max(0,min(1,(elapsed-.5)/.65))
                    hand={'x':command['x'],'y':y,'pointer_x':command['x'],'pointer_y':y,
                          'pinched':pinch,'ratio':.35 if pinch else 1.,'fist':False,'v_sign':False,
                          'open_palm':False,'extended':1,'open':.1,'sweeping':False,'thumbs_up':False}
            self.state_is(phase='on',frame=frame,hand=hand,event=None,time=now)
            self.stop_flag.wait(.035)

backend.CameraSession=MockCamera
backend.serve(SimpleNamespace(video=None,camera=0,port=8766,no_browser=True))
