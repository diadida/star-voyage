"""Check project-owned text for invalid UTF-8 and damaged display characters."""
from pathlib import Path
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
SUFFIXES = {'.html', '.css', '.js', '.mjs', '.py', '.md', '.json', '.bat'}


def main():
    checked = 0
    issues = []
    for path in ROOT.rglob('*'):
        if not path.is_file() or path.suffix not in SUFFIXES or 'vendor' in path.parts:
            continue
        try:
            text = path.read_bytes().decode('utf-8-sig')
        except UnicodeError as error:
            issues.append(f'{path.relative_to(ROOT)}: invalid UTF-8: {error}')
            continue
        checked += 1
        for number, line in enumerate(text.splitlines(), 1):
            bad = [char for char in line if char == '\ufffd'
                   or 0x80 <= ord(char) <= 0x9f or 0xe000 <= ord(char) <= 0xf8ff
                   or (unicodedata.category(char) == 'Cc' and char != '\t')]
            if bad:
                codes = ', '.join(f'U+{ord(char):04X}' for char in bad)
                issues.append(f'{path.relative_to(ROOT)}:{number}: {codes}')
    if issues:
        raise SystemExit('\n'.join(issues))
    print(f'PASS: {checked} project text files are UTF-8 with no replacement, control or private-use display characters')


if __name__ == '__main__':
    main()
