"""Local UI regression fixture: no physical camera is acquired.

Exercises pinch -> zoom while `sweeping` is true -> V toggle -> downward rotation
and a stationary thumbs-up to return. Never used by the normal launcher.
Optional --lock-test exercises the 1280×720 desktop layout. Start the
fixture in overview. The pointer locks Earth, dwells on Saturn, then
pinches over the camera toggle. Expect Earth close-up with gestures on.
"""
import sys
from pathlib import Path
from types import SimpleNamespace
import time

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import 星河漫游 as backend

class ScriptedCamera(backend.CameraSession):
    def run(self):
        started=time.monotonic();frame=0
        while not self.stop_flag.is_set():
            now=time.monotonic();t=now-started;frame+=1
            hand={'x':.5,'y':.5,'pointer_x':.5,'pointer_y':.5,'ratio':1.0,
                  'open':.65,'pinched':False,'fist':False,'v_sign':False,
                  'open_palm':True,'extended':4,'sweeping':False,'thumbs_up':False}
            event=None
            if '--lock-test' in sys.argv:
                # Same mirror calibration as FingerPointer, no camera access.
                x, y = (60, 309) if t < 1.3 else (60, 440) if t < 3.3 else (1180, 43)
                pinch = 5.3 <= t < 6.5
                hand.update(pointer_x=.08+.84*x/1280, pointer_y=.04+.88*y/720,
                            open_palm=False, extended=3 if pinch else 1,
                            pinched=pinch, ratio=.3 if pinch else 1.)
                if t >= 6.5:
                    hand=None
            elif 2<=t<5:
                hand.update(ratio=.35,open=.08,pinched=True,open_palm=False,extended=3)
            elif 5<=t<15:
                ratio=min(1.15,.35+(t-5)*.5)
                hand.update(ratio=ratio,open=(ratio-.25)/1.17,sweeping=True)
            elif 15<=t<17:
                hand.update(v_sign=True,ratio=.9,extended=2,open_palm=False)
            elif 17<=t<18:
                hand.update(y=min(.84,.22+(t-17)*1.3),sweeping=True)
            elif 18<=t<21:
                hand.update(thumbs_up=True,extended=0,open_palm=False)
            elif t>=21:
                hand=None
            self.state_is(phase='on',frame=frame,hand=hand,event=event,time=now)
            self.stop_flag.wait(.045)

backend.CameraSession=ScriptedCamera
backend.serve(SimpleNamespace(video=None,camera=0,port=8766,no_browser=True))
