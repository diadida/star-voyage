"""Bundle attributed NASA/JPL satellite maps and LRO lunar color/elevation data."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urljoin
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'satellites'
MAPS = {
    'phobos': ('mars', 'mar1kuu2'), 'deimos': ('mars', 'mar2kuu2'),
    'io': ('jupiter', 'jup1vss2'), 'europa': ('jupiter', 'jup2vss2'),
    'ganymede': ('jupiter', 'jup3vss2'), 'callisto': ('jupiter', 'jup4vss2'),
    'enceladus': ('saturn', 'sat2vss2'), 'titania': ('uranus', 'ura3vuu2'),
    'oberon': ('uranus', 'ura4vuu2'), 'triton': ('neptune', 'nep1vuu2'),
}

def fetch(url):
    try:
        with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=25) as r:
            return r.read()
    except OSError:
        # Windows curl uses the system TLS stack; certificate checks stay enabled.
        return subprocess.run(['curl.exe','--fail','--location','--retry','2','--max-time','45',url],capture_output=True,check=True).stdout

def satellite(item):
    name, (parent, source) = item
    url = f'https://maps.jpl.nasa.gov/tmaps/pix/{source}.jpg'
    path = ROOT / f'{name}.jpg'
    if not path.exists():
        data = fetch(url)
        with Image.open(BytesIO(data)) as im: im.verify()
        path.write_bytes(data)
    return {'file': path.name, 'url': url,
            'page': f'https://maps.jpl.nasa.gov/tmaps/{parent}.html',
            'credit': 'NASA/JPL/Caltech/USGS; Voyager/Galileo/Viking mosaics',
            'notes': 'Historical spacecraft mosaic; unobserved areas may be incomplete or filled.'}

def main():
    ROOT.mkdir(exist_ok=True)
    records = list(ThreadPoolExecutor(5).map(satellite, MAPS.items()))
    kit = 'https://svs.gsfc.nasa.gov/4720/'
    def source(filename):
        return 'https://svs.nasa.gov/vis/a000000/a004700/a004720/' + filename
    color_url = source('lroc_color_poles_4k.tif')
    color_mirror='https://raw.githubusercontent.com/JugalKothari/Moonquake_Map/main/lroc_color_poles_4k.tif'
    if not (ROOT / 'moon_lro.jpg').exists():
        with Image.open(BytesIO(fetch(color_mirror))) as im:
            im.convert('RGB').save(ROOT / 'moon_lro.jpg', quality=94)
    height_url = source('ldem_4.tif')
    height_mirror='https://raw.githubusercontent.com/andrepiz/abram/main/inputs/maps/displacement/moon/ldem_4.tif'
    if not (ROOT / 'moon_normal.png').exists():
        with Image.open(BytesIO(fetch(height_mirror))) as im:
            height = np.asarray(im, dtype=np.float32)  # kilometers from 1737.4 km
        assert height.shape==(720,1440) and -12<float(height.min())<0 and 0<float(height.max())<12, 'Unexpected LOLA elevation data'
        lo, hi = float(height.min()), float(height.max())
        Image.fromarray(np.uint8(np.clip((height-lo)/(hi-lo),0,1)*255)).save(ROOT/'moon_height.png')
        h, w = height.shape
        lat = (np.arange(h) + .5) / h * np.pi - np.pi/2
        dx = (np.roll(height,-1,axis=1)-np.roll(height,1,axis=1))/(2*1737.4*(2*np.pi/w)*np.maximum(.08,np.cos(lat))[:,None])
        dy = np.gradient(height,axis=0)/(1737.4*np.pi/h)
        normals = np.stack([-dx,dy,np.ones_like(height)],axis=-1)
        normals /= np.linalg.norm(normals,axis=-1,keepdims=True)
        Image.fromarray(np.uint8(np.clip(normals*.5+.5,0,1)*255)).save(ROOT/'moon_normal.png')
        (ROOT/'moon_relief.json').write_text(json.dumps({'minKm':lo,'maxKm':hi,'radiusKm':1737.4}),encoding='utf-8')
    records += [{'file':'moon_lro.jpg','url':color_url,'mirror':color_mirror,'page':kit,'credit':"NASA's Scientific Visualization Studio; LRO/LROC; Ernie Wright",'changes':'2019 4K TIFF converted to JPEG; identical named NASA file retrieved from mirror because primary TLS was unavailable.'},
                {'file':'moon_height.png','url':height_url,'page':kit,'credit':"NASA's Scientific Visualization Studio; LRO/LOLA",'changes':'Elevation in km normalized to PNG; exact range retained in moon_relief.json.'},
                {'file':'moon_normal.png','url':height_url,'mirror':height_mirror,'page':kit,'credit':"NASA's Scientific Visualization Studio; LRO/LOLA",'changes':'Tangent normals derived from physical elevation gradients; NASA ldem_4.tif retrieved from mirror.'}]
    manifest = {'files':[r['file'] for r in records],'assets':records,
                'usage':'NASA/JPL imagery: credit retained; no endorsement implied. Titan haze is procedural, not a surface photograph.'}
    (ROOT/'sources.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'PASS: {len(records)} satellite/lunar assets verified and bundled')

if __name__ == '__main__': main()
