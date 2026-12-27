"""Vendor the official Three.js r160 postprocessing modules and their imports."""
from pathlib import Path, PurePosixPath
from urllib.request import Request, urlopen
import posixpath
import re
from http.client import HTTPException

ROOT=Path(__file__).resolve().parents[1]/'assets'/'vendor'/'addons'
seen=set()
def fetch(name):
    if name in seen:return
    seen.add(name)
    target=ROOT/name
    target.parent.mkdir(parents=True,exist_ok=True)
    if not target.exists():
        url='https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/'+name
        error=None
        for base in ['https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/','https://unpkg.com/three@0.160.0/examples/jsm/']:
            for _ in range(2):
                try:
                    with urlopen(Request(base+name,headers={'User-Agent':'Mozilla/5.0'}),timeout=18) as response:
                        data=response.read()
                    target.write_bytes(data);error=None;break
                except (OSError,HTTPException) as caught:error=caught
            if error is None:break
        if error is not None:raise error
    source=target.read_text(encoding='utf-8')
    print('Cinematic runtime: '+name,flush=True)
    for ref in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",source):
        if ref.startswith('.'):
            dependency=posixpath.normpath(str(PurePosixPath(name).parent/ref))
            if dependency.startswith('..'):raise ValueError(dependency)
            fetch(dependency)

for item in ['postprocessing/EffectComposer.js','postprocessing/RenderPass.js','postprocessing/UnrealBloomPass.js','postprocessing/OutputPass.js']:
    fetch(item)
