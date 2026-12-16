"""Normalize model space to CAD units with downward screen Y. Keep root handles."""

from collections import Counter
from math import radians, cos, sin, isfinite
import re, unicodedata
import ezdxf
from ezdxf.disassemble import recursive_decompose
from ezdxf import path
from ezdxf.math import Matrix44


def clean(s):
    return re.sub(
        "%%[uUoO]",
        "",
        s.replace("%%c", "Ø")
        .replace("%%C", "Ø")
        .replace("%%d", "°")
        .replace("%%138", "²")
        .replace("%%%", "%"),
    ).strip()


def wrap(lines, limit):
    # Approximate CJK advance in em units, honoring explicit paragraph breaks.
    for line in lines:
        row = ""
        size = 0
        for char in line:
            w = 1 if unicodedata.east_asian_width(char) in ("W", "F") else 0.56
            if limit and row and size + w > limit:
                yield row
                row = ""
                size = 0
            row += char
            size += w
        yield row


def read(source):
    doc = ezdxf.readfile(source)
    model = doc.modelspace()
    items = []
    rects = []
    errors = Counter()
    tables = 0
    handles = {}

    def emit(points, width=0, *args):
        pts = [round(v, 2) for p in points for v in (p[0], -p[1])]
        if pts and all(map(isfinite, pts)):
            items.append([root, round(width, 3), pts, *args])

    def draw(e):
        k = e.dxftype()
        a = e.dxf
        if k in ("ATTRIB", "TEXT", "MTEXT"):
            multi = k == "MTEXT"
            angle = radians(e.get_rotation() if multi else a.rotation)
            h = abs(a.char_height if multi else a.height)
            pos = a.insert if multi else e.ocs().to_wcs(a.insert)
            # DWG column-height tags (group 50) can be mistaken for a rotation.
            if multi and abs(angle) > 6.29:
                angle = 0
            s = 0.84 if multi else a.width
            lines = e.plain_text().splitlines()
            if multi and h:
                lines = wrap(lines, a.width / h if a.width else 0)
            for j, line in enumerate(lines):
                txt = clean(line)
                if txt and h:
                    emit(
                        [
                            (
                                pos.x + (j + multi) * h * 1.4 * sin(angle),
                                pos.y - (j + multi) * h * 1.4 * cos(angle),
                            )
                        ],
                        h,
                        txt,
                        round(angle, 5),
                        round(s, 3),
                    )
        elif k == "LINE":
            emit([a.start, a.end])
        elif k in ("CIRCLE", "ARC", "SPLINE", "LWPOLYLINE", "POLYLINE", "ELLIPSE"):
            pts = list(path.make_path(e).flattening(0.75, segments=5))
            if 4 <= len(pts) <= 6 and k.endswith("POLYLINE"):
                xs, ys = zip(*[(p.x, -p.y) for p in pts])
                r = [min(xs), min(ys), max(xs), max(ys)]
                if (
                    len(set(map(round, xs))) == len(set(map(round, ys))) == 2
                    and len(set(zip(map(round, xs), map(round, ys)))) == 4
                ):
                    rects.append([round(v, 2) for v in r])
            emit(pts, abs(a.const_width) if k == "LWPOLYLINE" else 0)
        elif k in ("SOLID", "TRACE", "3DFACE"):
            emit(e.wcs_vertices(close=True), -1 if k != "3DFACE" else 0)
        elif k == "HATCH":
            for poly in path.from_hatch(e):
                emit(poly.flattening(1), -1 if a.solid_fill else 0)
        elif k not in ("ATTDEF", "POINT", "SEQEND"):
            errors[k] += 1

    for obj in model:
        root = obj.dxf.handle
        kind = obj.dxftype()
        handles[root] = [kind, obj.dxf.layer, obj.dxf.name if kind == "INSERT" else ""]
        try:
            if kind == "ACAD_TABLE":
                block = doc.blocks.get(obj.dxf.geometry)
                if not block:
                    errors[kind] += 1
                    continue
                transform = Matrix44.translate(*obj.dxf.insert)
                for e in recursive_decompose(block):
                    draw(e.copy().transform(transform))
                tables += 1
            else:
                for e in recursive_decompose([obj]):
                    draw(e)
        except Exception as exc:
            errors[kind + ":" + type(exc).__name__] += 1
    stats = dict(
        layers=len(doc.layers),
        entities=len(model),
        tables=tables,
        skipped=dict(errors),
        types=dict(Counter(x.dxftype() for x in model)),
    )
    return dict(items=items, rects=rects, stats=stats, handles=handles)
