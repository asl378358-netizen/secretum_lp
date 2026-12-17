"""Check that the retail site's files survived a copy or a deployment."""
import argparse
import hashlib
import re
from pathlib import Path
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
MANIFEST = ROOT / "SHA256SUMS"


def sha_stream(file):
    return hashlib.file_digest(file, "sha256").hexdigest()


def get(url, **headers):
    request = Request(url, headers={"Accept-Encoding": "identity", **headers})
    return urlopen(request, timeout=40)


def main():
    from verify_seo import local as check_seo
    check_seo()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Also verify each published file at this base URL")
    base = (parser.parse_args().url or "").rstrip("/")
    if base and urlsplit(base).scheme not in {"http", "https"}:
        parser.error("Use a complete HTTP(S) URL")
    expected = {}
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        digest, path = line.split("  ", 1)
        expected[path] = digest
    found = {p.relative_to(PUBLIC).as_posix() for p in PUBLIC.rglob("*") if p.is_file()}
    if found != set(expected):
        raise SystemExit(f"Missing: {sorted(set(expected)-found)}; unexpected: {sorted(found-set(expected))}")
    for path, digest in expected.items():
        with (PUBLIC / path).open("rb") as f:
            if sha_stream(f) != digest:
                raise SystemExit(f"Local hash mismatch: {path}")
    print(f"Local: {len(expected)} public files verified")
    if not base:
        return
    with get(base + "/healthz") as r:
        if r.status != 200 or r.read().strip() != b"ok":
            raise SystemExit("Wrong /healthz response")
    for path, digest in expected.items():
        suffix = "" if path == "index.html" else quote(path, safe="/")
        with get(base + "/" + suffix) as r:
            if r.status != 200 or sha_stream(r) != digest:
                raise SystemExit(f"Public hash mismatch: {path}")
    with get(base + "/secretum-v11/media/fantom.mp4", Range="bytes=0-15") as r:
        if (r.status != 206 or not re.fullmatch(r"bytes 0-15/\d+", r.headers.get("Content-Range", ""))
                or len(r.read()) != 16):
            raise SystemExit("Byte range is unavailable")
    print(f"Remote: {len(expected)} public files verified, /healthz OK, MP4 range OK")


if __name__ == "__main__":
    main()
