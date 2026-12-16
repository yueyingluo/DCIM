"""Independent native read versus the conversion route. Run from the repository root."""

from collections import Counter
from pathlib import Path
import json, subprocess, tempfile
import ezdxf


def verify(src):
    with tempfile.TemporaryDirectory() as tmp:
        if src.suffix == ".dwg":
            raw = Path(tmp) / "entities.json"
            converter = Path("frontend/node_modules/dwgdxf/dist/cli.js")
            dxf = raw.with_suffix(".dxf")
            subprocess.run(["node", "frontend/verify.mjs", src, raw], check=True)
            subprocess.run(["node", converter, src, dxf], check=True)
            native = json.loads(raw.read_bytes())
            method = "LibreDWG vs acadrust + ezdxf"
        else:
            from ezdxf.lldxf.tagger import ascii_tags_loader
            from ezdxf.lldxf.tags import group_tags

            dxf = src
            native = []
            active = False
            with src.open(encoding="utf-8-sig") as stream:
                for g in group_tags(ascii_tags_loader(stream)):
                    if g[0].value == "SECTION":
                        active = g.get_first_value(2) == "ENTITIES"
                    elif g[0].value == "ENDSEC":
                        active = False
                    elif active and g.get_first_value(67, 0) in ("0", 0):
                        native.append(
                            [
                                g.get_first_value(5, None),
                                g[0].value,
                                g.get_first_value(1, None),
                            ]
                        )
            method = "DXF ENTITIES group tags vs ezdxf modelspace"
        doc = ezdxf.readfile(dxf)
        model = doc.modelspace()
        report = {"method": method, "layers": len(doc.layers), "comparisons": {}}
        for k in ["TEXT", "LINE", "CIRCLE", "ARC", "LWPOLYLINE", "INSERT"]:
            first = {h: t for h, typ, t in native if typ == k}
            second = {e.dxf.handle: e for e in model if e.dxftype() == k}
            delta = second.keys() - first.keys()
            values = dict(
                source=len(first),
                normalized=len(second),
                onlySource=sorted(first.keys() - second.keys()),
                onlyNormalized={h: second[h].dxf.layer for h in sorted(delta)},
            )
            if k == "TEXT":
                values["differentText"] = sum(
                    first[h] != second[h].dxf.text for h in first.keys() & second.keys()
                )
            report["comparisons"][k] = values
        return report


if __name__ == "__main__":
    out = {
        p.name: verify(p)
        for p in sorted(Path("samples").glob("*"))
        if p.suffix in (".dwg", ".dxf")
    }
    Path("reports").mkdir(exist_ok=True)
    Path("reports/verification.json").write_text(
        json.dumps(out, indent=2, ensure_ascii=False), encoding="utf8"
    )
