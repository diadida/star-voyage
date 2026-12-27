"""Local web transport. Camera ownership stays in the injected session."""
from http.server import BaseHTTPRequestHandler
import json
import mimetypes
import os
import re
import secrets
from urllib.parse import parse_qs, unquote, urlsplit


# Serve only these application files at the root. No source directory listing.
PUBLIC_FILES = frozenset("""
    space.css space-v2.css space-system.css space-atlas.css space-legibility.css
    space-explore.css space-overview.css space-gestures.css space-cinema.css space-cinema.js space-stellar.js
    space.js space-scene.js space-objects.js space-assets.js space-explore.js
    space-explore-data.js space-materials.js space-layout.js space-labels.js
    space-audio.js space-station.js space-orbits.js space-effects.js space-bodies.js
    space-satellites.js space-science.js gesture-intent.js gesture-client.js
""".split())
MEDIA_TYPES = {
    '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.wav': 'audio/wav',
    '.glb': 'model/gltf-binary', '.wasm': 'application/wasm',
}
CHUNK_SIZE = 64 * 1024


def resolve_resource(root, path):
    name = path.removeprefix('/')
    if any(c in name for c in ('\\', ':', '\0')) or any(
            part in ('', '.', '..') for part in name.split('/')):
        return None
    if name not in PUBLIC_FILES and not name.startswith('assets/'):
        return None
    try:
        resource = (root / name).resolve(strict=True)
        if not resource.is_file():
            return None
        if name in PUBLIC_FILES:
            return resource if resource.parent == root and resource.name == name else None
        return resource if resource.is_relative_to(root / 'assets') else None
    except (OSError, ValueError, RuntimeError):
        return None


def audio_range(header, size):
    """Return a half-open byte interval, including open-ended and suffix ranges."""
    match = re.fullmatch(r'bytes=([0-9]*)-([0-9]*)', header)
    if not match or not any(match.groups()):
        raise ValueError('invalid byte range')
    first, last = match.groups()
    start = int(first) if first else max(0, size - int(last))
    stop = min(size, int(last) + 1) if first and last else size
    if start >= stop:
        raise ValueError('empty byte range')
    return start, stop


def stream_slice(source, target, start, stop):
    source.seek(start)
    remaining = stop - start
    while remaining > 0:
        chunk = source.read(min(CHUNK_SIZE, remaining))
        if not chunk:
            break
        target.write(chunk)
        remaining -= len(chunk)


def make_handler(root, session):
    root = root.resolve()
    key = secrets.token_urlsafe(32)
    page = (root / '星河漫游.html').read_text(encoding='utf-8')
    page = page.replace('name="session-key" content=""', f'name="session-key" content="{key}"', 1).encode('utf-8')

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def begin_response(self, code, length, media, cache_control, headers=None):
            self.send_response(code)
            self.send_header('Content-Type', media)
            if length is not None:
                self.send_header('Content-Length', str(length))
            self.send_header('Cache-Control', cache_control)
            self.send_header('X-Content-Type-Options', 'nosniff')
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            self.end_headers()

        def send_data(self, code, content, media):
            try:
                self.begin_response(code, len(content), media, 'no-store')
                if self.command != 'HEAD':
                    self.wfile.write(content)
            except ConnectionError:
                pass

        def send_file(self, resource):
            try:
                source = resource.open('rb')
            except OSError:
                self.json({'error': 'not found'}, 404)
                return
            with source:
                info = os.fstat(source.fileno())
                size = info.st_size
                media = MEDIA_TYPES.get(resource.suffix) or mimetypes.guess_type(resource.name)[0] or 'application/octet-stream'
                etag = f'W/"{info.st_mtime_ns:x}-{size:x}"'
                headers = {'ETag': etag}
                start, stop, code = 0, size, 200
                tags = self.headers.get('If-None-Match', '').split(',')
                if any(tag.strip() in (etag, etag[2:], '*') for tag in tags):
                    self.begin_response(304, None, media, 'no-cache', headers)
                    return
                if resource.suffix == '.wav':
                    headers['Accept-Ranges'] = 'bytes'
                    byte_range = self.headers.get('Range')
                    # A weak validator cannot satisfy If-Range. Send the full file then.
                    if byte_range and self.command == 'GET' and 'If-Range' not in self.headers:
                        try:
                            start, stop = audio_range(byte_range, size)
                        except ValueError:
                            headers['Content-Range'] = f'bytes */{size}'
                            self.begin_response(416, 0, media, 'no-cache', headers)
                            return
                        headers['Content-Range'] = f'bytes {start}-{stop-1}/{size}'
                        code = 206
                try:
                    self.begin_response(code, stop - start, media, 'no-cache', headers)
                    if self.command != 'HEAD':
                        stream_slice(source, self.wfile, start, stop)
                except ConnectionError:
                    # Scrubbing or navigating away can cancel a transfer.
                    pass

        def json(self, data, code=200):
            self.send_data(code, json.dumps(data, ensure_ascii=False).encode('utf-8'), 'application/json; charset=utf-8')

        def same_host(self):
            return self.headers.get('Host') == f'127.0.0.1:{self.server.server_port}'

        def authorize(self):
            provided = self.headers.get('X-Star-Key', '')
            if not self.same_host() or not provided.isascii() or not secrets.compare_digest(provided, key):
                self.json({'error': 'invalid session'}, 403)
                return None
            owner = self.headers.get('X-Star-Client', '')
            if not owner or len(owner) > 64:
                self.json({'error': 'invalid client'}, 400)
                return None
            return owner

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            url = urlsplit(self.path)
            if not self.same_host():
                self.json({'error': 'invalid host'}, 403)
                return
            path = unquote(url.path)
            if path.startswith('/assets/') or path.removeprefix('/') in PUBLIC_FILES:
                resource = resolve_resource(root, path)
                if resource is None:
                    self.json({'error': 'not found'}, 404)
                else:
                    self.send_file(resource)
                return
            if path in ('/', '/星河漫游.html'):
                self.send_data(200, page, 'text/html; charset=utf-8')
            elif url.path == '/api/hands' and self.command == 'GET':
                owner = self.authorize()
                if owner:
                    self.json(session.poll(owner, parse_qs(url.query).get('preview') == ['1']))
            elif url.path == '/favicon.ico' and self.same_host():
                self.send_data(204, b'', 'image/x-icon')
            else:
                self.json({'error': 'not found'}, 404)

        def do_POST(self):
            owner = self.authorize()
            if not owner:
                return
            if self.path == '/api/start':
                self.json(session.start(owner))
            elif self.path == '/api/stop':
                session.stop(owner)
                self.json({'phase': 'off'})
            else:
                self.json({'error': 'not found'}, 404)

    return Handler
