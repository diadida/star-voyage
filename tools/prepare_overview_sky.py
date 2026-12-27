"""Bundle the credited ESO / S. Brunier all-sky photographic panorama."""
from io import BytesIO
import json
from pathlib import Path
from urllib.request import Request, urlopen
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/'assets'/'sky'
SOURCE='https://cdn.eso.org/images/publicationjpg/eso0932a.jpg'

def main():
    DEST.mkdir(parents=True,exist_ok=True)
    target=DEST/'milky_way_eso.jpg'
    if not target.exists():
        with urlopen(Request(SOURCE,headers={'User-Agent':'Mozilla/5.0'}),timeout=40) as response:
            data=response.read()
        with Image.open(BytesIO(data)) as picture:
            picture.thumbnail((4096,2048),Image.Resampling.LANCZOS)
            picture.convert('RGB').save(target,quality=92,optimize=True)
    with Image.open(target) as picture:
        dimensions=list(picture.size);picture.verify()
    (DEST/'sources.json').write_text(json.dumps({
        'source':SOURCE,'page':'https://www.eso.org/public/images/eso0932a/',
        'credit':'ESO/S. Brunier','license':'CC BY 4.0',
        'license_url':'https://www.eso.org/public/outreach/copyright/',
        'changes':'Resized for a real-time sky sphere. Orientation and brightness adjusted by the renderer. No AI modification.',
        'files':['milky_way_eso.jpg'],'dimensions':dimensions,
    },ensure_ascii=False,indent=2),encoding='utf-8')
    print('Prepared ESO/S. Brunier panorama',dimensions,flush=True)

if __name__=='__main__':
    main()
