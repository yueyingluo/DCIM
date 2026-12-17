"""Build a self-contained read/review client from Vite output and preprocessed samples."""

import base64, gzip, json, re, sys
from pathlib import Path
from backend.store import DATA, ROOT, load, encode
from backend.topology import analyze_core, CORE_KEY

dist = ROOT / "frontend/dist"
html = (dist / "index.html").read_text(encoding="utf8")
js = next((dist / "assets").glob("*.js")).read_text(encoding="utf8")
css = next((dist / "assets").glob("*.css")).read_text(encoding="utf8")
samples = sorted(
    [
        load(p.parent.name)
        for p in DATA.glob("*/meta.json")
        if not list(p.parent.glob("source.*"))
    ],
    key=lambda a: a["name"],
)


def compact_geometry(key):
    """Encode successive CAD coordinates as integer deltas without rounding input."""
    path = DATA / key / "items.json.gz"
    with gzip.open(path) as source:
        items = json.load(source)
    last = [0, 0]
    for item in items:
        xy = item[2]
        for i, value in enumerate(xy):
            fixed = round(value * 100)
            axis = i % 2
            delta = fixed - last[axis]
            if fixed / 100 != value or max(abs(fixed), abs(delta)) >= 2**53:
                return base64.b64encode(path.read_bytes()).decode()
            xy[i] = delta
            last[axis] = fixed
    packed = gzip.compress(encode(items), compresslevel=6, mtime=0)
    return "d100:" + base64.b64encode(packed).decode()


payload = dict(
    topology={
        p["key"]: base64.b64encode(gzip.compress(encode(analyze_core(p)), mtime=0)).decode()
        for p in samples if p["key"] == CORE_KEY
    },
    projects=samples,
    data={s["key"]: compact_geometry(s["key"]) for s in samples},
)
html = re.sub('<script.*?</script>|<link rel="stylesheet"[^>]+>', "", html)
script = (
    "window.__offline="
    + json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c")
    + ";"
)
html = html.replace("</head>", "<style>" + css + "</style></head>").replace(
    "</body>",
    "<script>"
    + script
    + '</script><script type="module">'
    + js.replace("</script", "<\\/script")
    + "</script></body>",
)
Path(sys.argv[1]).write_text(html, encoding="utf8")
