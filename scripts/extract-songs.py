"""Extract the begena sections from a local copy of the app's score book.

Usage: python scripts/extract-songs.py path/to/BegenaKirarMezmursV1.pdf
Requires pypdf. The APK itself is never executed.
"""
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata
from pypdf import PdfReader

source = Path(sys.argv[1])
reader = PdfReader(source)
text = "\n".join(page.extract_text() for page in reader.pages[11:])
headings = list(re.finditer(r"(?m)^\s*(\d{1,3})\.\s*", text))[2:]
assert [int(m[1]) for m in headings] == list(range(1, 121))
destinations = {int(re.match(r"(\d+)\.", entry['/Title'])[1]): reader.get_destination_page_number(entry) + 1
                for entry in reader.outline if isinstance(entry, dict) and re.match(r"\d+\.", entry['/Title'])}
songs = []
for index, match in enumerate(headings):
    number = int(match[1])
    block = text[match.end():headings[index + 1].start() if index + 1 < len(headings) else len(text)]
    marker = re.search(r"\(በገና\)", block)
    end = re.search(r"\(ክራር\)", block[marker.end():]) if marker else None
    assert marker and end, f"Missing instrument boundary: {number}"
    header = " ".join(block[:marker.start()].split())
    raw = block[marker.end():marker.end() + end.start()].replace('@nigatsystems', '').strip()
    notes = []
    for line in unicodedata.normalize('NFKC', raw).splitlines():
        # Explicit repeat marks apply to the written line; bare (14) is a note phrase.
        repeat = re.search(r"\(([2-9])\s*x?\)|/([2-9])/", line)
        count = int(next(g for g in repeat.groups() if g)) if repeat else 1
        line = re.sub(r"\([2-9]\s*x?\)|/[2-9]/", '', line)
        assert not re.search(r'[06789]', line), f"Unexpected note digit: {number}: {line}"
        groups = re.findall(r'[1-5]+', line)
        if groups:
            # Dashes separate phrases in this source, rather than specifying timed rests.
            notes.extend([' '.join(groups)] * count)
    assert notes, f"No notation: {number}"
    before_qenet, qenet = header.split('ቅኝት', 1)
    title = re.split(r'[(/]', before_qenet)[0].strip()
    artist = before_qenet[len(title):].strip(' ()')
    qenet = qenet.strip(' -()')
    preset = 'selamta' if 'ላምታ' in qenet else 'wanen' if 'ትዝታ' in qenet else 'anchihoye'
    songs.append(dict(id=f'nigat-{number:03}', geez=title, by=artist or 'Nigat Systems', preset=preset,
                      notes='\n'.join(notes), sourceNotation=raw, sourceHeading=header, sourcePage=destinations[number]))

output = Path(__file__).resolve().parents[1] / 'src' / 'data'
output.mkdir(exist_ok=True)
(output / 'nigat-songs.json').write_text(json.dumps(songs, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
print(f'Extracted {len(songs)} songs; PDF SHA-256: {hashlib.sha256(source.read_bytes()).hexdigest()}')
