"""Fetch the attributed planet maps and the local Three.js runtime."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from http.client import HTTPException
import json
from pathlib import Path
import shutil
import sys
import time
from urllib.request import Request, urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TEXTURES = ROOT / 'assets' / 'planets'
VENDOR = ROOT / 'assets' / 'vendor'
FILES = ['mercury.jpg', 'venus_surface.jpg', 'venus_atmosphere.jpg', 'mars.jpg',
         'jupiter.jpg', 'saturn.jpg', 'saturn_ring_alpha.png', 'uranus.jpg',
         'neptune.jpg', 'earth_daymap.jpg', 'earth_nightmap.jpg', 'earth_clouds.jpg',
         'earth_normal_map.tif', 'earth_specular_map.tif', 'stars.jpg',
         'stars_milky_way.jpg', 'sun.jpg', 'moon.jpg']


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=45) as response:
                return response.read()
        except (OSError, HTTPException):
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def texture(name):
    output = TEXTURES / name.replace('.tif', '.png')
    if output.exists():
        with Image.open(output) as picture:
            picture.verify()
        return output.name
    data = fetch('https://www.solarsystemscope.com/textures/download/2k_' + name)
    with Image.open(BytesIO(data)) as picture:
        picture.verify()
    if name.endswith('.tif'):
        with Image.open(BytesIO(data)) as picture:
            picture.convert('RGB').save(output)
    else:
        output.write_bytes(data)
    return output.name


def main():
    TEXTURES.mkdir(parents=True, exist_ok=True)
    VENDOR.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for name in pool.map(texture, FILES):
            print('Texture: ' + name, flush=True)
    for name, source in {
        'three.module.js': 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
        'OrbitControls.js': 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js',
        'THREE-LICENSE.txt': 'https://cdn.jsdelivr.net/npm/three@0.160.0/LICENSE',
    }.items():
        destination = VENDOR / name
        if not destination.exists():
            destination.write_bytes(fetch(source))
        print('Runtime: ' + name, flush=True)
    source_cache = Path.home() / 'AppData' / 'Local' / 'StarAtlas' / 'models'
    if source_cache.is_dir():
        models = ROOT / 'assets' / 'models'
        models.mkdir(exist_ok=True)
        for model in source_cache.glob('*.onnx'):
            shutil.copy2(model, models / model.name)
    manifest = {
        'source': 'https://www.solarsystemscope.com/textures/',
        'credit': 'Planet textures by Solar System Scope / INOVE',
        'license': 'CC BY 4.0',
        'license_url': 'https://creativecommons.org/licenses/by/4.0/',
        'changes': 'TIFF normal and specular maps converted to PNG for browser use.',
        'files': [name.replace('.tif', '.png') for name in FILES],
    }
    (TEXTURES / 'sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print('All space assets are ready.', flush=True)


def prepare_details():
    """Keep close-up maps at 4K; load them only when their planet is visited."""
    folder = TEXTURES / 'hires'
    folder.mkdir(exist_ok=True)
    names = ['earth_daymap.jpg', 'mars.jpg', 'jupiter.jpg', 'saturn.jpg', 'moon.jpg', 'saturn_ring_alpha.png']
    def detail(name):
        destination = folder / name
        if not destination.exists():
            data = fetch('https://www.solarsystemscope.com/textures/download/8k_' + name)
            with Image.open(BytesIO(data)) as picture:
                picture.thumbnail((4096, 2048), Image.Resampling.LANCZOS)
                if name.endswith('.png'):
                    picture.save(destination)
                else:
                    picture.convert('RGB').save(destination, quality=93, optimize=True)
        return name
    with ThreadPoolExecutor(max_workers=2) as pool:
        for name in pool.map(detail, names):
            print('Close-up map: ' + name, flush=True)
    (folder / 'sources.json').write_text(json.dumps({
        'source': 'https://www.solarsystemscope.com/textures/',
        'credit': 'Solar System Scope / INOVE', 'license': 'CC BY 4.0',
        'changes': '8K originals reduced to 4K for real-time close-up viewing.',
        'files': names,
    }, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
    if '--high-res' in sys.argv:
        prepare_details()
