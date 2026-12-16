"""Content-addressed imports. Keep originals, geometry, extraction and review separate."""

from pathlib import Path
import gzip, hashlib, json, os, subprocess, tempfile
from threading import RLock
from .geometry import read
from .sheets import recognize

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("DCIM_DATA", ROOT / "data"))
DATA.mkdir(exist_ok=True, parents=True)
lock = RLock()


def encode(obj):
    return json.dumps(
        obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()


def save(folder, meta):
    tmp = folder / "meta.part"
    tmp.write_bytes(encode(meta))
    tmp.replace(folder / "meta.json")


def load(key):
    folder = DATA / key
    meta = json.loads((folder / "meta.json").read_bytes())
    if (folder / "review.json").exists():
        meta.update(json.loads((folder / "review.json").read_bytes()))
    return meta


def import_file(path, name=None, decoded=None):
    raw = path.read_bytes()
    key = hashlib.sha256(raw).hexdigest()[:20]
    folder = DATA / key
    with lock:
        if (folder / "meta.json").exists():
            return load(key)
        folder.mkdir(exist_ok=True)
        suffix = path.suffix.lower()
        src = folder / ("source" + suffix)
        if not path.resolve().is_relative_to((ROOT / "samples").resolve()):
            src.write_bytes(raw)
        else:
            src = path
        if decoded is None:
            if suffix == ".dwg":
                dxf = folder / "intermediate.dxf"
                try:
                    subprocess.run(
                        [
                            "node",
                            ROOT / "frontend/node_modules/dwgdxf/dist/cli.js",
                            src,
                            dxf,
                        ],
                        check=True,
                        timeout=150,
                        capture_output=True,
                    )
                    decoded = read(dxf)
                finally:
                    dxf.unlink(missing_ok=True)
            else:
                decoded = read(src)
        meta = recognize(decoded)
        meta.update(key=key, name=name or path.name, revision=0, size=len(raw))
        for stem in ["items", "handles"]:
            with gzip.open(folder / (stem + ".json.gz"), "wb", compresslevel=4) as fp:
                fp.write(encode(decoded[stem]))
        save(folder, meta)
        return meta


if __name__ == "__main__":
    for src in sorted((ROOT / "samples").glob("*")):
        if src.suffix.lower() in [".dxf", ".dwg"]:
            m = import_file(src)
            print(m["name"], len(m["sheets"]), m["warnings"])
