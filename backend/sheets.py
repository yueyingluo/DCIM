"""Geometric candidates, title anchors and schedule reconciliation. All coords are model units."""

import re
from collections import Counter, defaultdict
from statistics import median

CODE = re.compile(r"(?:[A-Za-z0-9]+-){2,}\d{1,4}$")
TITLE = re.compile(r"图|说明|表|敷设|接线|系统|平面|大样")


def category(name):
    for pattern, kind in [
        ("目录", "目录"),
        ("说明", "设计说明"),
        ("表|清单", "设备材料表"),
        ("平面|布置", "平面图"),
        ("大样|安装|敷设", "安装详图"),
        ("系统|接线|单线|架构|干线|原理|示意|框架|配电", "配电系统图"),
    ]:
        if re.search(pattern, name):
            return kind
    return "其他"


def area(r):
    return (r[2] - r[0]) * (r[3] - r[1])


def inside(r, x, y):
    return r[0] <= x <= r[2] and r[1] <= y <= r[3]


def overlap(a, b):
    return max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(
        0, min(a[3], b[3]) - max(a[1], b[1])
    )


def frames(rects, unit):
    result = []
    for r in sorted(rects, key=area, reverse=True):
        w, h = r[2] - r[0], r[3] - r[1]
        if min(w, h) < unit * 55 or not 0.45 < w / h < 3.5:
            continue
        if not any(overlap(r, b) > 0.91 * area(r) for b in result):
            result.append(r)
    return result


def signature(t, texts):
    x, y, h, code = t
    nearby = [
        ((x - i) / h, (y - j) / h, name)
        for i, j, z, name in texts
        if abs(h - z) < h * 0.025
        and abs(x - i) < h * 20
        and abs(y - j) < h * 21
        and name != code
    ]
    names = [
        (abs(dy - 14) + abs(dx) * 0.15, name)
        for dx, dy, name in nearby
        if 4 < dy < 19 and TITLE.search(name)
    ]
    nums = [
        (abs(dx) + abs(dy), int(name))
        for dx, dy, name in nearby
        if abs(dy) < 6 and name.isdecimal() and len(name) < 5
    ]
    if names and nums:
        return min(names)[1], min(nums)[1]
    if (
        names
        and 14 < min((dy for dx, dy, n in nearby if n == min(names)[1]), default=0) < 18
        and re.search(r"[A-Z]+\d+-[A-Z]+-\d+$", code)
    ):
        return min(names)[1], 0


def recognize(doc):
    texts = [(*e[2], e[1], e[3]) for e in doc["items"] if len(e) > 3 and e[1] > 0]
    unit = median([t[2] for t in texts] or [1])
    boxes = frames(doc["rects"], unit)
    sheets = []
    warnings = []
    catalog = {}
    evidence = []

    def add(rect, name, number="", seq=0, method="闭合图框", notes=None):
        sheets.append(
            dict(
                bounds=[round(x, 2) for x in rect],
                title=name,
                number=number,
                seq=seq,
                method=method,
                issues=notes or [],
                category=category(name),
            )
        )

    # Number-like text in equipment schedules must have a nearby title AND sheet index.
    anchors = []
    for t in texts:
        x, y, h, code = t
        if not CODE.fullmatch(code):
            continue
        title = signature(t, texts)
        if title:
            anchors.append((*t, *title))
    bycode = {a[3]: a for a in anchors}
    # Directory entries form repeated columns of codes, with smaller text on a common baseline.
    columns = defaultdict(list)
    for x, y, h, code in texts:
        if CODE.fullmatch(code) and any(
            code.split("-")[:2] == key.split("-")[:2] for key in bycode
        ):
            columns[round(x / h)].append((x, y, h, code))
    for col in columns.values():
        if (
            len(col) < 4
            or median(
                [
                    b - a
                    for a, b in zip(
                        sorted(t[1] for t in col), sorted(t[1] for t in col)[1:]
                    )
                ]
            )
            > 8 * col[0][2]
        ):
            continue
        for x, y, h, code in col:
            row = [
                (x - i, n)
                for i, j, z, n in texts
                if h * 5 < x - i < h * 30
                and abs(j - y) < h * 0.65
                and TITLE.search(n)
                and abs(h - z) < 1
            ]
            catalog[code] = min(row)[1] if row else "目录名待核"
            if code in bycode and not bycode[code][-1]:
                seq = [
                    int(n)
                    for i, j, z, n in texts
                    if 14 * h < x - i < 30 * h
                    and abs(j - y) < h * 0.65
                    and n.isdecimal()
                    and len(n) < 4
                ]
                if seq:
                    bycode[code] = (*bycode[code][:-1], seq[0])
    # Calibrate the unframed title strip from intact frames of the same scale.
    models = defaultdict(list)
    unframed = []
    for x, y, h, code, name, seq in bycode.values():
        r = next((r for r in boxes if inside(r, x, y)), None)
        if r:
            models[round(h)].append([r[2] - r[0], r[3] - r[1], r[2] - x, r[3] - y])
            add(r, name, code, seq, "外框 + 图签")
        else:
            unframed.append((x, y, h, code, name, seq))
    for x, y, h, code, name, seq in unframed:
        model = models.get(round(h))
        if model:
            w, H, dx, dy = [median(z) for z in zip(*model)]
            right = x + dx
            bottom = y + dy
            # Use actual row extent, e.g. a header rising above the standard paper size.
            left = right - w
            near = [
                j - 1.4 * z
                for i, j, z, n in texts
                if left < i < right and bottom - 1.22 * H < j < bottom and z < h * 10
            ]
            top = min([bottom - H] + [j - h * 6 for j in near])
            add(
                [left, top, right, bottom],
                name,
                code,
                seq,
                "同排图签推算",
                ["未找到闭合外框，按同尺寸图签推算"],
            )
        else:
            # Oversize schematics: horizontal bands from neighboring anchors, then whitespace between plots.
            peers = sorted(a[0] for a in anchors if abs(a[1] - y) < h * 10)
            neighbors = [a[1] for a in anchors if a[1] < y - h * 10]
            top = max(neighbors, default=y - 600 * h) + 8 * h
            bottom = y + 14 * h
            pts = [
                e[2]
                for e in doc["items"]
                if top < e[2][1] < bottom and (len(e) == 3 or e[1] < h * 15)
            ]
            pts = [p for p in pts if min(peers) - 900 * h < p[0] < max(peers) + 480 * h]
            if len(peers) > 1:
                step = median([b - a for a, b in zip(peers, peers[1:])])
                pts = [p for p in pts if x - step * 0.08 < p[0] < x + step * 0.92]
            else:
                close = [r for r in boxes if top < r[1] < r[3] < bottom and r[0] < x]
                if close:
                    pts = [
                        p
                        for p in pts
                        if min(r[0] for r in close) - 5 * h < p[0] < x + 25 * h
                    ]
            xs = [x] + [i for p in pts for i in p[::2]]
            ys = [y] + [j for p in pts for j in p[1::2]]
            add(
                [min(xs) - h * 6, min(ys) - h * 9, max(xs) + h * 14, max(ys) + h * 6],
                name,
                code,
                seq,
                "分区 + 图签",
                ["组合区域，需核对外边界"],
            )
    # Framed, unnumbered pages. Page numbers are separate from the drawing identifier.
    for r in boxes:
        if any(overlap(s["bounds"], r) > 0.65 * area(r) for s in sheets):
            continue
        l, u, right, b = r
        H = b - u
        ts = [(x, y, h, n) for x, y, h, n in texts if inside(r, x, y)]
        if len(ts) < 2:
            continue
        if any("图纸名称" in n for *_, n in ts) and any(
            "一次系统图" == n for *_, n in ts
        ):
            ns = sorted(
                (x, int(n))
                for x, y, h, n in ts
                if y > b - H * 0.012
                and x > right - H * 0.2
                and n.isdecimal()
                and len(n) <= 4
            )
            codes = [
                n for *_, n in ts if re.search(r"\bTX-\d+$", n) or n == "电池开关柜"
            ]
            add(
                r,
                "一次系统图" + (" · " + codes[0] if codes else ""),
                "",
                ns[0][1] if ns else 0,
                "外框 + 页码",
                ["原图同名，按柜号及页码区分"],
            )
            if len(ns) > 1:
                evidence.append(ns[-1][1])
        else:
            names = [
                (h, n)
                for x, y, h, n in ts
                if TITLE.search(n) and len(n) < 38 and n not in ["图纸名称", "图纸编号"]
            ]
            add(
                r,
                max(names, default=(0, "未命名图纸"))[1],
                method="外框候选",
                notes=["未匹配完整图签"],
            )
    if not sheets:
        ps = [e[2] for e in doc["items"]]
        if not ps:
            raise ValueError("未检测到可显示的模型空间图元")
        xs = [v for p in ps for v in p[::2]]
        ys = [v for p in ps for v in p[1::2]]
        add(
            [min(xs) - unit, min(ys) - unit, max(xs) + unit, max(ys) + unit],
            "未拆分区域",
            method="整图保留",
            notes=["未识别到图框，请手动划分"],
        )
    sheets.sort(key=lambda s: (s["seq"] or 99999, *s["bounds"][1::-1]))
    # Snap tiny coordinate discrepancies only on edges that overlap in the other axis.
    for ix, a in enumerate(sheets):
        for other in sheets[ix + 1 :]:
            if not overlap(a["bounds"], other["bounds"]):
                continue
            for first, last in [(a, other), (other, a)]:
                for axis in (0, 1):
                    left = first["bounds"]
                    right = last["bounds"]
                    if 0 < left[axis + 2] - right[axis] < unit * 0.002:
                        left[axis + 2] = right[axis] = round(
                            (left[axis + 2] + right[axis]) / 2, 2
                        )
    counts = Counter(s["title"] for s in sheets)
    for index, s in enumerate(sheets, 1):
        s["id"] = str(index)
        if not s["seq"]:
            s["seq"] = index
            s["issues"].append("缺少原始页码")
        if any(a[3] == s["number"] and not a[-1] for a in anchors):
            s["issues"].append("图签缺页码，按目录补全")
        l, u, r, b = s["bounds"]
        text_count = sum(inside(s["bounds"], x, y) for x, y, h, n in texts)
        s["textCount"] = text_count
        if text_count < 25:
            s["issues"].append("文字稀少，核对是否漏图")
        if s["method"] == "同排图签推算":
            if any(
                l < x < r and (0 <= y - u < 1.1 * h or 0 <= b - y < 0.2 * h)
                for x, y, h, n in texts
            ):
                s["issues"].append("文字靠近裁切边缘")
        if counts[s["title"]] > 1:
            s["issues"].append("同名图纸，请核对图号")
        if any(
            o is not s and overlap(o["bounds"], s["bounds"]) > 0.005 * area(s["bounds"])
            for o in sheets
        ):
            s["issues"].append("拆分范围有重叠")
        if catalog and s["number"] not in catalog:
            s["issues"].append("图号未在目录识别到")
        if s["number"] in catalog:
            norm = lambda n: re.sub(r"[^\w]", "", n)
            if norm(catalog[s["number"]]) != norm(s["title"]):
                s["issues"].append("目录名称不同：" + catalog[s["number"]])
        if s["number"] and sum(a[3] == s["number"] for a in anchors) > 1:
            s["issues"].append("重复图号")
        s["original"] = s["bounds"][:]
    if evidence and median(evidence) != len(sheets):
        warnings.append("图签总张数与拆分结果不一致")
    missing = {k: v for k, v in catalog.items() if k not in bycode}
    if missing:
        warnings.append(f"目录有 {len(missing)} 个图号未匹配到图签")
    if len(anchors) > len(bycode):
        warnings.append("多个图签使用同一图号")
    # Detect long out-of-frame markup crossing an otherwise complete sheet.
    for sh in sheets:
        l, t, r, b = sh["bounds"]
        for handle, _, pts, *rest in doc["items"]:
            if rest or len(pts) != 4:
                continue
            x, y, i, j = pts
            if abs(i - x) < r - l and abs(y - j) < b - t:
                continue
            if max(x, i) <= l or min(x, i) >= r or max(y, j) <= t or min(y, j) >= b:
                continue
            if abs(i - x) < 0.1 or abs(j - y) < 0.1:
                continue
            if max(
                0,
                min((l - x) / (i - x), (r - x) / (i - x)),
                min((t - y) / (j - y), (b - y) / (j - y)),
            ) < min(
                1,
                max((l - x) / (i - x), (r - x) / (i - x)),
                max((t - y) / (j - y), (b - y) / (j - y)),
            ):
                sh.setdefault("outside", []).append(handle)
        if sh.get("outside"):
            sh["issues"].append("跨框长线已在单图隐藏，请对照总览")
    if doc["stats"]["skipped"]:
        warnings.append("存在未渲染对象，请核对原图")
    return dict(
        sheets=sheets,
        stats=doc["stats"],
        catalog=catalog,
        missing=missing,
        warnings=warnings,
        totalHint=int(median(evidence)) if evidence else len(catalog),
    )
