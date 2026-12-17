"""Verify the shipped tree. --refresh is only for intentional, reviewed releases."""
import argparse, hashlib, json, os, re, sys
from pathlib import Path
sys.dont_write_bytecode = True
from tools.validate_egger import VERSION
ROOT = Path(__file__).resolve().parent
SITE = ROOT / 'public'
STUDIO = SITE / 'studio'
SUMS = ROOT / 'SHA256SUMS'
digest = lambda b: hashlib.sha256(b).hexdigest()


def check(ok, reason):
    if not ok:
        raise SystemExit(f'ERROR: {reason}')


def verify(refresh):
    from verify_seo import local as check_seo
    check_seo()
    html = (SITE/'index.html').read_text(encoding='utf-8')
    ui = (STUDIO/'ui.js').read_text(encoding='utf-8')
    check(VERSION in html and VERSION in ui, 'catalog version')
    assets = json.loads(re.search('<script id="assets" type="application/json">(.*?)</script>', html, re.S)[1])
    check(len(assets['films']) == 18, 'expected 18 videos')
    check('id="try-egger"' in html and 'secretum-lp1-demo.' not in html, 'LP2 links')
    for rel in [*assets['images'].values(), *(v['url'] for v in assets['films'].values()), 'model.html']:
        file = (SITE/rel).resolve()
        check(file.is_relative_to(SITE) and file.is_file(), rel)
    for name in ('owner', 'trim'):
        index = json.loads((SITE/'films'/f'{name}.jump.json').read_bytes())
        check((SITE/'films'/f'{name}.mp4').stat().st_size == index['size'], f'{name}.mp4 changed')
        check(set(map(float, index['cuts'])) == {row[0] for row in assets['films'][name]['chapters'][1:]}, 'chapter index')
    wood = STUDIO / 'wood'
    catalog = json.loads((wood/'catalog.json').read_bytes())
    original = json.loads((ROOT/'tools/original/index.json').read_bytes())
    records = lambda rows: [(r['code'], r['st'], r['name'], r['url'], r['src']) for r in rows]
    check(records(catalog)==records(original), 'EGGER metadata differs from approved records')
    check(len({d['code'] for d in catalog})==len(catalog)==77, 'palette')
    for key, prefix in [('thumb','thumb/'), ('texture',''), ('detailPath','detail/')]:
        seen=set()
        for row in catalog:
            rel=prefix+row['code']+'.webp'
            check(row[key]==rel and row['detail'] and row['grain']=='vertical', rel)
            data=(wood/rel).read_bytes()
            check(data[:4]==b'RIFF' and data[8:12]==b'WEBP', rel)
            seen.add(digest(data))
        check(len(seen)==77, f'duplicate {key}')
    files = ['rooms/rear.webp','secretum.svg','ui.js','scene.js','ui.css']
    files += [f'rooms/{k}{ext}.webp' for k in range(4) for ext in ('','mask')]
    files += [f'rooms/thumb/{key}.webp' for key in ('0','1','2','3','3mask')]
    files += [f'wall/{prefix}{k}.webp' for k in range(7,12) for prefix in ('','thumb/')]
    for rel in files:
        check((STUDIO/rel).is_file(), rel)
    sizes={f.relative_to(STUDIO).as_posix():f.stat().st_size for f in sorted(STUDIO.rglob('*'))
           if f.is_file() and 'thumb' not in f.parts}
    rx=r'window\.eggBytes=({.*?})</script>'
    embedded=json.loads(re.search(rx,html)[1])
    if embedded!=sizes and refresh:
        html=re.sub(rx,lambda m:'window.eggBytes='+json.dumps(sizes,separators=(',',':'))+'</script>',html)
        (SITE/'index.html').write_bytes(html.encode())
    else:
        check(embedded==sizes, 'progress weights drift')
    # Only deployment sources, tests, and versioned tooling go into this manifest.
    files = [ROOT / f for f in ('.dockerignore','.gitattributes','.gitignore','Caddyfile',
              'Dockerfile','README.md','railway.toml','verify_release.py','verify_seo.py')]
    for directory in ('public','qa','licenses','tools'):
        for p in (ROOT/directory).rglob('*'):
            check(not p.is_symlink(),p)
            if p.is_file() and '__pycache__' not in p.parts:
                check(p.stat().st_size < 100_000_000 and p.suffix not in ('.zip','.env','.pem','.key'),p)
                files.append(p)
    # Keep the release's case-sensitive path order on Windows as well as Linux.
    files.sort(key=lambda p: p.relative_to(ROOT).parts)
    manifest=''.join(f'{digest(p.read_bytes())}  {p.relative_to(ROOT).as_posix()}\n' for p in files)
    if refresh:
        SUMS.write_bytes(manifest.encode())
    else:
        check(SUMS.read_bytes()==manifest.encode(),'SHA256SUMS mismatch. Inspect changes before updating.')
    print('OK',VERSION,len(files),'files, 18 films, 77 decors, 231 wood maps. SHA256SUMS:', digest(manifest.encode()))

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--refresh',action='store_true')
    verify(cli.parse_args().refresh)
