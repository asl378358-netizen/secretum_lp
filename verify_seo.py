"""REG.RU static and live SEO release checks. Uses only Python's standard library."""
from argparse import ArgumentParser
from hashlib import sha256
from html.parser import HTMLParser
import os
from pathlib import Path
import re
import sys
import time
from urllib.request import build_opener, HTTPRedirectHandler, Request
from urllib.error import HTTPError, URLError
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent
SITE = ROOT / 'public'
BRANCH = 'reg-build'
DOMAIN = 'build.secretum.top'
BASE = 'https://' + DOMAIN + '/'
GUIDE = 'proem-s1/'
OWNERS = {'yandex-verification': '55a4ae922aa08188',
          'google-site-verification': '0oguMaEsNsyVIbTNU8RIgkGw80Sk1nCmpY3jcMwMv0o'}
ASSETS = ['main.js', 'style.css', 'fonts/onest.ttf', 'media/moscow-installation.webp', 'films/moscow-installation.mp4', 'docs/Secretum_Swing_v4.pdf', 'docs/Secretum_Sliding_v4.pdf', 'docs/Secretum_Extensions_v4.pdf']
BAD = re.compile(r'\b(?:noindex|nofollow|none|noimageindex|unavailable_after)\b', re.I)
TEST = re.compile(r'(?:\.railway\.app|localhost|127\.0\.0\.1)', re.I)


def require(ok, message):
    if not ok:
        raise ValueError(message)


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_head = False
        self.meta = {}
        self.canon = []
        self.paths = set()

    def handle_endtag(self, tag):
        if tag == 'head':
            self.in_head = False

    def handle_starttag(self, tag, attrs):
        d = {k: v or '' for k, v in attrs}
        if tag == 'head':
            self.in_head = True
        if tag == 'body':
            self.in_head = False
        if tag == 'meta':
            key = (d.get('name') or d.get('property', '')).lower()
            content = d.get('content', '').strip()
            if key in ('robots', 'googlebot', 'yandex', 'yandexbot', 'googlebot-image'):
                require(not BAD.search(content), 'restrictive meta ' + key)
            if self.in_head:
                self.meta.setdefault(key, []).append(content)
        if tag == 'link' and 'canonical' in d.get('rel', '').lower().split():
            require(self.in_head, 'canonical outside head')
            self.canon.append(d.get('href'))
        for attr in ('src', 'href', 'poster'):
            value = d.get(attr, '')
            require(not TEST.search(value[:400]), 'test host in ' + tag)
            if value and (tag == 'script' or (tag == 'link' and d.get('rel') == 'stylesheet')):
                path = value.removeprefix(BASE).split('?')[0].removeprefix('./').lstrip('/')
                require(re.fullmatch(r'[\w./-]+', path) and '..' not in path, 'unsafe local asset')
                self.paths.add(path)


def inspect_html(data):
    page = Head()
    page.feed(data.decode('utf-8-sig'))
    page.close()
    require(page.canon == [BASE], 'canonical must be the single production root')
    require(page.meta.get('og:url') == [BASE], 'og:url must match production')
    require(not TEST.search(str(page.meta)), 'test host in metadata')
    for key, expected in OWNERS.items():
        require(page.meta.get(key) == [expected], 'missing/changed ' + key)
    return page.paths


def inspect_robots(data):
    directives = []
    for line in data.decode('utf-8-sig').splitlines():
        content = line.split('#')[0].strip()
        if content:
            key, sep, value = content.partition(':')
            require(sep, 'malformed robots.txt')
            directives.append((key.lower().strip(), value.strip()))
    # Exact policy for the public sites. Review new groups explicitly.
    require(directives == [('user-agent', '*'), ('disallow', '/api/'), ('allow', '/'),
                           ('sitemap', BASE + 'sitemap.xml')], 'robots.txt policy or sitemap changed')


def inspect_map(data):
    xml = ET.fromstring(data.decode('utf-8-sig'))
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    expected = [BASE, BASE + GUIDE]
    require(xml.tag == ns + 'urlset' and len(xml) == len(expected), 'unexpected sitemap size')
    for row, url in zip(xml, expected):
        require(row.tag == ns + 'url' and len(row) == 1 and row[0].tag == ns + 'loc'
                and len(row[0]) == 0 and row[0].text == url, 'invalid sitemap URL or extra elements')


def inspect_guide(data):
    page = Head()
    page.feed(data.decode('utf-8-sig'))
    page.close()
    require(page.canon == [BASE + GUIDE], 'incorrect guide canonical')
    require(page.meta.get('og:url') == [BASE + GUIDE], 'incorrect guide og:url')
    require(not TEST.search(str(page.meta)), 'test host in guide metadata')
    require(data == (SITE / GUIDE / 'index.html').read_bytes(), 'guide differs from this revision')
    return page.paths


def local():
    if os.environ.get('GITHUB_ACTIONS') == 'true':
        require(os.environ['GITHUB_REF_NAME'] == BRANCH, 'wrong production branch')
    paths = inspect_html((SITE / 'index.html').read_bytes()) | set(ASSETS)
    paths.update(inspect_guide((SITE / GUIDE / 'index.html').read_bytes()))
    require(('href="/' + GUIDE + '"') in (SITE / 'index.html').read_text('utf8'), 'missing guide link')
    inspect_robots((SITE / 'robots.txt').read_bytes())
    inspect_map((SITE / 'sitemap.xml').read_bytes())
    for path in paths:
        f = SITE / path
        require(f.is_file() and f.stat().st_size and not f.is_symlink(), 'missing asset ' + path)
    for f in (SITE / 'legal').glob('*.html'):
        require(re.search(r'<meta\b[^>]*name=["\']robots["\'][^>]*noindex', f.read_text('utf-8'), re.I),
                'legal page lost noindex: ' + f.name)
    print('Local SEO checks OK', DOMAIN, len(paths), 'assets', flush=True)
    return paths


class Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


client = build_opener(Direct)


def check_tags(headers, private, label):
    values = headers.get_all('X-Robots-Tag') or []
    require(len(values) <= 1, 'duplicate X-Robots-Tag on ' + label)
    rule = ','.join(values)
    require(('noindex' in rule.lower()) if private else not BAD.search(rule),
            'wrong X-Robots-Tag on ' + label + ': ' + rule)


def fetch(path, private=False, head=False):
    request = Request(BASE + path, method='HEAD' if head else 'GET',
                      headers={'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache',
                               'User-Agent': 'Secretum-Release-Check/1'})
    with client.open(request, timeout=16) as response:
        require(response.status == 200 and response.url == BASE + path, 'unexpected status on ' + path)
        check_tags(response.headers, private, path or '/')
        mime = response.headers.get_content_type()
        if head:
            require(mime != 'text/html' and response.headers.get('Content-Length') != '0',
                    'empty or HTML asset ' + path)
            return
        body = response.read(4000000)
        require(bool(body), 'empty document ' + path)
        if path == GUIDE:
            require(mime == 'text/html', 'wrong guide type')
        if path in ('', 'robots.txt', 'sitemap.xml'):
            types = {'': ('text/html',), 'robots.txt': ('text/plain',),
                     'sitemap.xml': ('application/xml', 'text/xml')}
            require(mime in types[path], 'incorrect MIME ' + path)
            require(response.headers.get_content_charset('utf-8').lower() in ('utf-8', 'utf8'),
                    'wrong charset ' + path)
            require(body == (SITE / (path or 'index.html')).read_bytes(),
                    'published bytes differ from this revision: ' + (path or '/'))
        return body


def live(paths):
    inspect_html(fetch(''))
    inspect_guide(fetch(GUIDE))
    inspect_robots(fetch('robots.txt'))
    inspect_map(fetch('sitemap.xml'))
    for path in sorted(paths):
        fetch(path, head=True)
    for path in ('healthz', 'legal/privacy.html', '?code=seo-invalid', '?token=seo-invalid'):
        fetch(path, private=True)
    if (SITE / 'model.html').exists():
        require(fetch('model.html', private=True) == (SITE / 'model.html').read_bytes(), 'model mismatch')
    try:
        client.open(BASE + 'index.html?utm_source=release&photo=12', timeout=15)
    except HTTPError as exc:
        require(exc.code in (301, 308) and exc.headers.get('Location') == BASE + '?utm_source=release&photo=12',
                'index redirect lost destination or query string')
    else:
        raise ValueError('index.html is not redirected')
    print('Live SEO checks OK', BASE, sha256((SITE / 'index.html').read_bytes()).hexdigest())


if __name__ == '__main__':
    cli = ArgumentParser()
    cli.add_argument('--live', action='store_true')
    cli.add_argument('--wait', type=int, default=0, help='maximum wait in seconds for the REG.RU poller')
    args = cli.parse_args()
    paths = local()
    if args.live:
        deadline = time.monotonic() + args.wait
        while True:
            try:
                live(paths)
                break
            except (ValueError, OSError, URLError, ET.ParseError) as err:
                if time.monotonic() >= deadline:
                    sys.exit('::error::REG.RU live release not verified: ' + str(err))
                print('Waiting for deployment:', err, flush=True)
                time.sleep(20)
