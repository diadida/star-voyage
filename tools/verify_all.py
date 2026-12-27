"""Run offline regression checks with synthetic landmarks and a blank model input, never a live camera."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / 'tools'


def main():
    node = shutil.which('node')
    if not node:
        raise SystemExit('运行前端回归测试需要 Node.js，建议使用 Node.js 24。')
    for folder in (ROOT, TOOLS):
        for path in folder.glob('*.py'):
            compile(path.read_bytes(), str(path), 'exec')
    for path in sorted(ROOT.glob('*.js')):
        subprocess.run([node, '--check', path], cwd=ROOT, check=True)
    checks = [TOOLS / 'check_text_encoding.py', *sorted(TOOLS.glob('test_*.py')),
              *sorted(TOOLS.glob('test_*.mjs')), TOOLS / 'verify_space_backend.py']
    for path in checks:
        print(f'\n--- {path.name} ---', flush=True)
        command = [node] if path.suffix == '.mjs' else [sys.executable, '-B']
        subprocess.run([*command, path], cwd=ROOT, check=True)
    print(f'\nPASS: syntax and all {len(checks)} checks')


if __name__ == '__main__':
    main()
