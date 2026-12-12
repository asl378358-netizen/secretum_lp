"""Reacquire EGGER scans using immutable checksums.

Run from the root of the source package:
    python toolsdata/restore.py              # all boards
    python toolsdata/restore.py H1180 H1181 # selected boards only
    python toolsdata/restore.py --details    # also download detail views
Requires original/index.json. No third-party modules.
"""
import argparse, concurrent.futures, hashlib, json, os, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen


def restore(task):
    code,url,name,digest=task
    loc=Path(name)
    if loc.is_absolute() or '..' in loc.parts or not loc.parts or loc.parts[0]!='original':
        raise ValueError(f'Некорректный путь для {code}')
    parsed=urlsplit(url)
    if parsed.scheme!='https' or parsed.hostname!='egger-russia.ru' or not parsed.path.startswith('/upload/iblock/'):
        raise ValueError(f'Проверьте ссылку производителя для {code}')
    if loc.exists():
        if hashlib.sha256(loc.read_bytes()).hexdigest()==digest: return f'{code} · файл уже проверен'
        raise ValueError(f'{loc} отличается от эталона, перезапись отменена')
    loc.parent.mkdir(exist_ok=True,parents=True)
    for i in range(3):
        try:
            with urlopen(url,timeout=160) as inp: data=inp.read()
            if hashlib.sha256(data).hexdigest()!=digest:
                raise ValueError(f'{code} · контрольная сумма не совпадает. Сверьте изображение заново с карточкой.')
            with tempfile.NamedTemporaryFile(dir=loc.parent,delete=False) as out: out.write(data)
            os.replace(out.name,loc)
            return f'{code} · проверен {loc}'
        except (OSError,ConnectionError) as err:
            if i>=2: raise
            time.sleep(i+2)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('codes',nargs='*')
    parser.add_argument('--details',action='store_true')
    args=parser.parse_args()
    catalog=json.loads(Path('original/index.json').read_text(encoding='utf-8'))
    if len(catalog)!=77 or len({m['sha256'] for m in catalog})!=77:
        raise ValueError('Ожидалось 77 уникальных сканов')
    unknown=set(args.codes)-{m['code'] for m in catalog}
    if unknown: raise ValueError('Неизвестные коды '+str(unknown))
    tasks=[]
    for m in catalog:
        if args.codes and m['code'] not in args.codes: continue
        tasks.append((m['code'],m['src'],m['file'],m['sha256']))
        if args.details: tasks.append((m['code'],m['detail']['small'],m['detail']['file'],m['detail']['sha256']))
    failures=[]
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        results={pool.submit(restore,t):t[0] for t in tasks}
        for fut in concurrent.futures.as_completed(results):
            try: print(fut.result(),flush=True)
            except Exception as exc:
                failures.append(results[fut]);print(results[fut],str(exc),file=sys.stderr)
    print(f'Проверено {len(tasks)-len(failures)} из {len(tasks)}')
    return int(bool(failures))


if __name__=='__main__': sys.exit(main())
