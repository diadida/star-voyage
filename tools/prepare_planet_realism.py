"""Prepare attributed close-up maps without upscaling lower-resolution originals."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import URLError
from http.client import HTTPException
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets' / 'planets' / 'hires'
SOURCES = {
    'mercury.jpg': '8k_mercury.jpg',
    'venus_atmosphere.jpg': '4k_venus_atmosphere.jpg',
    'earth_nightmap.jpg': '8k_earth_nightmap.jpg',
    'earth_clouds.jpg': '8k_earth_clouds.jpg',
}
MIRRORS = {
    'mercury.jpg': 'https://solar-system-atlas.pages.dev/planets/mercury-8k.jpg',
    'venus_atmosphere.jpg': 'https://solar-system-atlas.pages.dev/planets/venus_atmosphere-4k.jpg',
    'earth_nightmap.jpg': 'https://solar-system-atlas.pages.dev/planets/earth_nightmap-4k.jpg',
    'earth_clouds.jpg': 'https://solar-system-atlas.pages.dev/planets/earth_clouds-4k.jpg',
}

def prepare(item):
    name, remote = item
    destination = DEST / name
    if not destination.exists():
        url = 'https://www.solarsystemscope.com/textures/download/' + remote
        for source in (url, MIRRORS[name]):
            try:
                with urlopen(Request(source, headers={'User-Agent': 'Mozilla/5.0'}), timeout=15) as response:
                    data = response.read()
                break
            except (OSError, URLError, HTTPException):
                if source == MIRRORS[name]:
                    raise
        with Image.open(BytesIO(data)) as image:
            image.thumbnail((4096, 2048), Image.Resampling.LANCZOS)
            image.convert('RGB').save(destination, quality=94, optimize=True)
    with Image.open(destination) as image:
        image.verify()
    print('Prepared ' + name, flush=True)

def main():
    DEST.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(prepare, SOURCES.items()))
    manifest = json.loads((DEST / 'sources.json').read_text(encoding='utf-8'))
    manifest['files'] = sorted(set(manifest['files']) | SOURCES.keys())
    manifest['changes'] = 'Original 4K / 8K maps capped at 4096 x 2048 for lazy close-up loading. No upscaling.'
    manifest['closeup_sources'] = {name: 'https://www.solarsystemscope.com/textures/download/' + remote
                                   for name, remote in SOURCES.items()}
    manifest['public_cache_fallbacks'] = MIRRORS
    manifest['fallback_credit'] = 'Solar Atlas public cache of Solar System Scope / INOVE textures (CC BY 4.0).'
    (DEST / 'sources.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')

if __name__ == '__main__':
    main()
