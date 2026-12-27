"""Integration checks for local assets, API isolation and generated hand landmarks and an empty frame."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def main():
    # Optional local test clip exercises the full detector. Default never opens a live device.
    clip = Path(sys.argv[1]).resolve(strict=True) if len(sys.argv) == 2 else None
    args = ([str(ROOT / '星河漫游.py'), '--no-browser', '--video', str(clip)] if clip
            else [str(ROOT / 'tools' / 'offline_hand.py')])
    process = subprocess.Popen(
        [sys.executable, '-B', '-u', *args],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8',
        env={**os.environ, 'PYTHONIOENCODING': 'utf-8'}, cwd=ROOT)
    try:
        line = process.stdout.readline()
        match = re.search(r'http://127\.0\.0\.1:\d+/', line)
        if not match:
            raise RuntimeError('Local server failed to start: ' + (process.stderr.read() if not line else line))
        address = match.group(0).rstrip('/')

        def request(path, headers=None, method='GET', expected=200):
            try:
                with urlopen(Request(address + path, headers=headers or {}, method=method), timeout=20) as response:
                    result = response.read(), response.headers.get_content_type()
                    assert response.status == expected, (path, response.status)
                    return result
            except HTTPError as error:
                assert error.code == expected, (path, error.code, expected)
                return error.read(), error.headers.get_content_type()

        page, media = request('/')
        assert media == 'text/html' and '星河漫游'.encode() in page
        key = re.search(rb'name="session-key" content="([^"]+)"', page).group(1).decode()
        headers = {'X-Star-Key': key, 'X-Star-Client': 'space-integration-check'}
        # Discover first-party assets independently of the HTTP allowlist.
        resources = {
            '/' + p.name: 'text/javascript' if p.suffix == '.js' else 'text/css'
            for p in ROOT.iterdir()
            if p.is_file() and p.suffix in ('.js', '.css') and p.name.startswith(('space', 'gesture-'))
        }
        resources.update({
            '/assets/vendor/three.module.js': 'text/javascript',
            '/assets/vendor/OrbitControls.js': 'text/javascript',
        })
        for resource, kind in resources.items():
            body, actual = request(resource)
            assert actual == kind and len(body) > 100, resource
        with urlopen(Request(address + '/space.js', method='HEAD'), timeout=5) as head:
            assert not head.read() and int(head.headers['Content-Length']) == (ROOT / 'space.js').stat().st_size
            assert head.headers['Cache-Control'] == 'no-cache'
            etag = head.headers['ETag']
            assert etag
        assert request('/space.js', {'If-None-Match': etag}, expected=304)[0] == b''
        assert request('/space.js', {'If-None-Match': '"stale"'})[0] == (ROOT / 'space.js').read_bytes()
        for path in ('/', '/api/hands'):
            with urlopen(Request(address + path, headers=headers), timeout=5) as dynamic:
                assert dynamic.headers['Cache-Control'] == 'no-store' and not dynamic.headers.get('ETag')
        for path in ('/space_http.py', '/space_vision.py', '/tools/verify_space_backend.py'):
            request(path, expected=404)
        print(f'PASS: {len(resources)} JS/CSS routes, HEAD, ETag 304, changed content and uncached sessions', flush=True)
        image_count = 0
        for folder in ('/assets/planets/', '/assets/planets/hires/', '/assets/satellites/'):
            manifest = json.loads(request(folder + 'sources.json')[0])
            for name in manifest['files']:
                data, actual = request(folder + name)
                assert actual.startswith('image/') and len(data) > 1000, name
                image_count += 1
        print(f'PASS: app, local JS/CSS, runtime and all {image_count} texture files', flush=True)
        panorama, media = request('/assets/sky/milky_way_eso.jpg')
        assert media == 'image/jpeg' and panorama[:2] == b'\xff\xd8' and len(panorama) > 100000
        sky_source = json.loads(request('/assets/sky/sources.json')[0])
        assert sky_source['credit'] == 'ESO/S. Brunier' and sky_source['license'] == 'CC BY 4.0'
        print('PASS: bundled ESO panorama and attribution manifest', flush=True)
        for name, kind in [('earth_bmng.jpg','image/jpeg'),('jupiter_cassini.jpg','image/jpeg'),('iss.glb','model/gltf-binary')]:
            body, actual = request('/assets/nasa/'+name)
            assert actual == kind and len(body) > 10000, name
        body, kind = request('/assets/vendor/addons/libs/draco/gltf/draco_decoder.wasm')
        assert kind == 'application/wasm' and body[:4] == b'\0asm'
        for name in ('stellar-drift','lunar-tides','rings-of-light'):
            path = '/assets/audio/'+name+'.wav'
            full, kind = request(path)
            assert kind == 'audio/wav' and full[:4] == b'RIFF' and full[8:12] == b'WAVE'
            partial, kind = request(path, {'Range':'bytes=100-199'}, expected=206)
            assert partial == full[100:200]
            tail, _ = request(path, {'Range':'bytes=-40'}, expected=206)
            assert tail == full[-40:]
            size = len(full)
            with urlopen(Request(address + path, headers={'Range': f'bytes={size-20}-'}), timeout=5) as part:
                assert part.status == 206 and part.read() == full[-20:]
                assert part.headers['Content-Range'] == f'bytes {size-20}-{size-1}/{size}'
                assert part.headers['Content-Length'] == '20'
                assert part.headers['Accept-Ranges'] == 'bytes'
            for invalid in ('999999999-', '4-2', '-0', '-', '1-3,6-8'):
                assert request(path, {'Range': 'bytes=' + invalid}, expected=416)[0] == b''
        print('PASS: NASA images, NASA GLB, Draco WASM and all three audio tracks including byte-range seeking', flush=True)
        request('/api/hands', expected=403)
        request('/api/start', method='POST', expected=403)
        request('/api/hands', {'X-Star-Key': 'wrong', 'X-Star-Client': 'test'}, expected=403)
        request('/assets/%2e%2e/space.js', expected=404)
        request('/assets/%2e%2e/%2e%2e/AGENTS.md', expected=404)
        print('PASS: unauthenticated camera access and static path traversal rejected', flush=True)
        start = json.loads(request('/api/start', headers, method='POST')[0])
        assert start['phase'] in ('loading', 'on'), start
        hands = []
        deadline = time.monotonic() + 16
        while time.monotonic() < deadline:
            packet = json.loads(request('/api/hands?preview=1', headers)[0])
            assert packet['phase'] != 'error', packet
            if packet.get('hand'):
                hand = packet['hand']
                assert all(isinstance(hand[k], (float, int)) for k in ('x', 'y', 'open', 'ratio'))
                assert 0 <= hand['open'] <= 1 and isinstance(hand['fist'], bool)
                assert isinstance(hand['thumbs_up'], bool)
                hands.append(hand)
                if len(hands) >= 6:
                    assert packet.get('preview'), 'Preview missing'
                    break
            time.sleep(.12)
        assert len(hands) == 6, 'Expected six valid hand states'
        other = {**headers, 'X-Star-Client': 'another-tab'}
        assert json.loads(request('/api/hands', other)[0])['phase'] == 'off'
        request('/api/stop', other, method='POST')
        assert json.loads(request('/api/hands', headers)[0])['phase'] == 'on'
        request('/api/stop', headers, method='POST')
        assert json.loads(request('/api/hands', headers)[0])['phase'] == 'off'
        method = 'video inference' if clip else 'blank model input + simulated landmarks'
        print(f'PASS: {method}, preview, per-tab ownership and stop ({len(hands)} hand packets)', flush=True)
    finally:
        process.terminate()
        process.communicate(timeout=8)


if __name__ == '__main__':
    main()
