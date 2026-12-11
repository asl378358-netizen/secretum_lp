"""Проверка комплекта Secretum. Запуск из любой директории, Python 3.11+."""
import argparse
import hashlib
import json
import struct
import subprocess
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request, urlopen

BUNDLE = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((BUNDLE / "manifest.json").read_text(encoding="utf-8"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def probe(path):
    args = ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)]
    return json.loads(subprocess.check_output(args))


def top_level_atoms(path):
    atoms = []
    end = path.stat().st_size
    with path.open("rb") as source:
        while source.tell() < end:
            start = source.tell()
            size, kind = struct.unpack(">I4s", source.read(8))
            if size == 1:
                size = struct.unpack(">Q", source.read(8))[0]
            elif size == 0:
                size = end - start
            require(source.tell() <= start + size <= end, f"{path.name}: повреждён контейнер MP4")
            atoms.append(kind)
            source.seek(start + size)
    return atoms


def check_published(base, entry, media_type):
    url = urljoin(base.rstrip("/") + "/", MANIFEST["publicPath"] + entry["file"])
    if media_type == "image/webp":
        req = Request(url, headers={"Accept-Encoding": "identity"})
        with urlopen(req, timeout=30) as reply:
            require(reply.status == 200 and reply.headers.get_content_type() == media_type, url)
            require(hashlib.file_digest(reply, "sha256").hexdigest() == entry["sha256"], url + " WebP SHA")
        return
    total = entry["bytes"]
    for start in [0, total // 2, total - 16]:
        end = start + 15
        req = Request(url, headers={"Range": f"bytes={start}-{end}", "Accept-Encoding": "identity"})
        with urlopen(req, timeout=30) as reply:
            require(reply.status == 206 and reply.headers.get_content_type() == media_type, url)
            require(reply.headers.get("Content-Range") == f"bytes {start}-{end}/{total}", url + " Content-Range")
            require(reply.read(17) == entry_bytes(entry["file"], start), url + " Range body")


def entry_bytes(filename, start):
    # Эталонные байты приложенного пакета также проверены по SHA-256.
    with (BUNDLE / "media" / filename).open("rb") as source:
        source.seek(start)
        return source.read(16)


def audio_signature(path):
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-t", "3", "-map", "0:a:0", "-ac", "2",
           "-ar", "48000", "-f", "s16le", "pipe:1"]
    pcm = subprocess.check_output(cmd)
    samples = [v for (v,) in struct.iter_unpack("<h", pcm)]
    require(len(samples) == 3 * 48000 * 2, path.name + ": длительность звука")
    rms = (sum(x*x for x in samples) / len(samples)) ** .5
    require(30 < rms < 2000, path.name + ": тишина или неверный уровень")
    return hashlib.sha256(pcm).digest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media-dir", type=Path, default=BUNDLE / "media")
    parser.add_argument("--url", help="Корень лендинга для проверки HTTP и Range")
    args = parser.parse_args()
    works = MANIFEST["works"]
    require(len(works) == len({w["id"] for w in works}) == len({w["title"] for w in works}) == 6, "Нужно 6 роликов")
    common_audio = set()
    for w in works:
        for kind in ("video", "poster"):
            item = w[kind]
            p = args.media_dir / item["file"]
            require(p.stat().st_size == item["bytes"] and digest(p) == item["sha256"], p.name + ": размер или SHA-256")
        clip, poster = [args.media_dir / w[k]["file"] for k in ("video", "poster")]
        info = probe(clip)
        video, audio = info["streams"]
        require((video["codec_name"], video["pix_fmt"], video["avg_frame_rate"]) == ("h264", "yuv420p", "30/1"), clip.name)
        require((audio["codec_name"], audio["profile"], int(audio["sample_rate"]), audio["channels"]) == ("aac", "LC", 48000, 2), clip.name)
        require(int(video["nb_frames"]) == w["frames"] and info["format"]["tags"]["title"] == w["title"], clip.name)
        require(abs(float(info["format"]["duration"]) - w["durationSeconds"]) <= .035, clip.name + ": длительность")
        pic = probe(poster)["streams"][0]
        require(pic["codec_name"] == "webp" and (pic["width"], pic["height"]) ==
                (video["width"], video["height"]) == (w["width"], w["height"]), poster.name)
        atoms = top_level_atoms(clip)
        require(atoms.index(b"moov") < atoms.index(b"mdat"), clip.name + ": faststart")
        common_audio.add(audio_signature(clip))
        if args.url:
            check_published(args.url, w["video"], "video/mp4")
            check_published(args.url, w["poster"], "image/webp")
        print(f'OK  {w["title"]}  {w["width"]}×{w["height"]}  {w["durationSeconds"]} с')
    require(len(common_audio) == 1, "Начало звуковой дорожки различается")
    print("OK  12 файлов совпали с эталоном. Проверены 6 видеопотоков, обложки и общий эмбиент.")


if __name__ == "__main__":
    main()
