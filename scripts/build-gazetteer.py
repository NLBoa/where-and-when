"""Builds assets/gazetteer.tsv.gz from GeoNames (CC BY 4.0). Only needed to refresh the town list.
Usage: python3 scripts/build-gazetteer.py <folder with cities500.txt and admin1CodesASCII.txt>

One town a line, most people first:
name, ascii name if it reads differently, country, region, lat, lon, people, other names (plain form, split by |)."""

import gzip, pathlib, re, sys, unicodedata

src = pathlib.Path(sys.argv[1])
GONE = {'PPLH', 'PPLCH', 'PPLQ', 'PPLW'}  # historical, abandoned and destroyed places
SPECIAL = str.maketrans(
    {'ł': 'l', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th', 'ı': 'i', 'ħ': 'h', 'ə': 'e'}
)
SHORT = [('st', 'saint'), ('ste', 'sainte'), ('mt', 'mount'), ('ft', 'fort')]


def plain(s):
    """The same folding as normalize() in server/places/normalize.ts. Keep the two alike."""
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c)[0] != 'M').translate(SPECIAL)
    s = re.sub(r"[’'`´.ʻʼ‘]", '', s).replace('&', ' and ')
    s = ''.join(c if unicodedata.category(c)[0] in 'LN' else ' ' for c in s)
    s = re.sub('^the ', '', ' '.join(s.split()))
    for a, b in SHORT:
        s = re.sub(rf'\b{a}\b', b, s, flags=re.A)
    return s


def is_latin(s):
    return all('LATIN' in unicodedata.name(c, '') for c in s if c.isalpha())


def one_off(a, b):
    return len(a) == len(b) and sum(x != y for x, y in zip(a, b)) == 1


def other_names(alts, known, people):
    limit = None if people >= 100_000 else 8 if people >= 15_000 else 2
    keep = []
    for a in alts:
        # All capitals is an airport code; all small letters is a machine's spelling of another alphabet.
        if len(a) < 3 or a.isupper() or a.islower() or not is_latin(a):
            continue
        p = plain(a)
        if len(p) < 3 or p in known or p in keep:
            continue
        # Smaller towns skip what typing already forgives: one letter off, or the same name with a word added.
        if people < 100_000 and any(one_off(p, k) or f' {k} ' in f' {p} ' for k in known):
            continue
        keep.append(p)
    return keep[:limit]


regions = {}
for line in open(src / 'admin1CodesASCII.txt', encoding='utf8'):
    code, name, *_ = line.rstrip('\n').split('\t')
    regions[code] = name

rows = []
for line in open(src / 'cities500.txt', encoding='utf8'):
    f = line.rstrip('\n').split('\t')
    if f[7] in GONE:
        continue
    name, country, people = f[1], f[8], int(f[14] or 0)
    own, ascii_ = plain(name), plain(f[2])
    rows.append(
        (
            people,
            name,
            '' if ascii_ == own else ascii_,
            country,
            regions.get(f'{country}.{f[10]}', ''),
            f'{float(f[4]):.4f}',
            f'{float(f[5]):.4f}',
            str(people),
            '|'.join(other_names(f[3].split(','), {own, ascii_}, people)),
        )
    )
rows.sort(key=lambda r: (-r[0], r[3], r[4], r[1]))

out = pathlib.Path(__file__).parent.parent / 'assets' / 'gazetteer.tsv.gz'
with open(out, 'wb') as raw, gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0, compresslevel=9) as g:
    g.write('\n'.join('\t'.join(r[1:]) for r in rows).encode())
print(len(rows), 'towns', sum(len(r[8].split('|')) for r in rows if r[8]), 'other names', out.stat().st_size, 'bytes')
