"""Build a self-contained read/review client from Vite output and preprocessed samples."""

import base64, gzip, json, re, sys
from pathlib import Path
from backend.store import DATA, ROOT, load, encode
from backend.topology import analyze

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

payload = dict(
    topology={
        p["key"]: base64.b64encode(gzip.compress(encode(analyze(p)), mtime=0)).decode()
        for p in samples
    },
    projects=samples,
    data={
        s["key"]: base64.b64encode(
            (DATA / s["key"] / "items.json.gz").read_bytes()
        ).decode()
        for s in samples
    },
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
