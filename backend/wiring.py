"""Sheet-local, scale-relative single-line recovery for unfamiliar CAD layouts."""

from collections import defaultdict, deque
from math import dist, floor
import re
from statistics import median

from .topology import Mark

# Classify the entire tag. Preserve the original spelling and handle as evidence.
TAGS = [
    (r"(?:市电(?:电源)?|电网|GRID|UTILITY)[\w .-]*", "市电"),
    (r"(?:柴发(?!电源进线)|柴油发电机|GEN|DG)[\w .-]*", "柴油发电机"),
    (r"(?:电源(?!进线)|SOURCE)[\w .-]*", "电源"),
    (r"(?:变压器|(?:[\w.-]+-)?(?:TX|TR|T))[- .#]*\d+[\w.-]*|变压器", "变压器"),
    (r"(?:[\w.-]+-)?UPS[ .#-]*[\w.-]*(?:\s*KVA)?", "UPS"),
    (r"(?:主进线|备用进线|电源进线|柴发电源进线|市电进线)[ .#-]*[\w.-]*", "进线开关"),
    (r"(?:QF|QS|CB|[AMV]?C[CB]B?|MCCB|断路器|开关|母联|旁路)[ .#-]*[\w.-]*", "断路器"),
    (r"(?:FU|熔断器)[ .#-]*[\w.-]*", "熔断器"),
    (r"(?:ATS|双电源切换)[ .#-]*[\w.-]*", "双电源切换"),
    (r"(?:整流器|RECT)[ .#-]*[\w.-]*", "整流器"),
    (r"(?:母线|BUS|BUSBAR)[ .#-]*[\w.-]*", "母线"),
    (r"(?:列头柜|RPP)[ .#-]*[\w.-]*", "列头柜"),
    (r"(?:末端负载|负载|负荷|出线去向|LOAD)[ .#-]*[\w.-]*", "末端负载"),
]
SOURCES = {"市电", "柴油发电机", "电源"}
LOADS = {"列头柜", "末端负载"}


def classify(text):
    for pattern, kind in TAGS:
        if re.fullmatch(pattern, text.strip(), re.I):
            return kind


def recover(graph, sheet, items):
    left, top, right, bottom = sheet["bounds"]

    def inside(x, y):
        return left <= x <= right and top <= y <= bottom

    tags = []
    for handle, height, xy, *extra in items:
        if not extra or not inside(*xy[:2]):
            continue
        kind = classify(extra[0])
        if kind:
            tags.append((Mark(sheet, *xy[:2], extra[0], handle), kind, height))
    if not tags:
        return False

    size = median([h for _, _, h in tags if h > 0] or [(right - left) / 200])
    if size <= 0:
        return False
    tolerance = size * 0.04
    # Use separate row / column indexes. Only endpoints split another wire:
    # a plain interior X crossing has no electrical junction.
    step = max(size * 8, max(right - left, bottom - top) / 128)
    index = defaultdict(list)
    segments = []
    cuts = []
    for handle, _, pts, *extra in items:
        if extra or len(pts) < 4 or len(pts) > 64:
            continue
        if len(pts) > 4 and pts[:2] == pts[-2:]:
            continue  # closed symbol outlines and frames
        for i in range(0, len(pts) - 2, 2):
            a, b = tuple(pts[i : i + 2]), tuple(pts[i + 2 : i + 4])
            if not (inside(*a) and inside(*b)) or dist(a, b) < size * 0.35:
                continue
            axis = int(abs(a[0] - b[0]) < tolerance)
            if abs(a[1 - axis] - b[1 - axis]) > tolerance:
                continue
            lo, hi = sorted((a[axis], b[axis]))
            fixed = (a[1 - axis] + b[1 - axis]) / 2
            for cell in range(floor(lo / step), floor(hi / step) + 1):
                index[axis, floor(fixed / step), cell].append(len(segments))
            segments.append((axis, lo, hi, fixed, handle))
            cuts.append([a, b])

    def nearby(point, radius):
        if not segments:
            return
        for axis in (0, 1):
            x, y = point[axis], point[1 - axis]
            for col in range(
                floor((x - radius) / step), floor((x + radius) / step) + 1
            ):
                for row in range(
                    floor((y - radius) / step), floor((y + radius) / step) + 1
                ):
                    for k in index.get((axis, row, col), ()):
                        _, lo, hi, fixed, _ = segments[k]
                        along = min(hi, max(lo, x))
                        p = (fixed, along) if axis else (along, fixed)
                        if dist(point, p) <= radius:
                            yield dist(point, p), k, p

    anchors = defaultdict(list)
    ambiguous = set()
    occurrences = defaultdict(int)
    for mark, kind, height in tags:
        occurrences[mark.handle] += 1
        key = f"{sheet['id']}:{mark.handle}:{occurrences[mark.handle]}"
        graph.node(
            key,
            kind,
            mark,
            编号=mark.text,
            识别="标注候选",
            用途=next(
                (
                    r
                    for r in (
                        "母联",
                        "旁路",
                        "主进线",
                        "备用进线",
                        "电源进线",
                        "柴发电源进线",
                        "市电进线",
                    )
                    if mark.text.startswith(r)
                ),
                None,
            ),
        )
        choices = sorted(nearby((mark.x, mark.y), 1.5 * (height or size)))
        if not choices:
            continue
        distance, k, point = choices[0]
        for d, other, p in choices[1:]:
            if d > distance + tolerance:
                break
            if other == k:
                continue
            # Equal projections on a T are unambiguous only at a real endpoint.
            if dist(p, point) > tolerance or not any(
                dist(end, point) <= tolerance for j in (k, other) for end in cuts[j][:2]
            ):
                ambiguous.update((k, other))
        anchors[k, point].append(key)
        cuts[k].append(point)

    # Keep the segment in each vertex key until a real endpoint joins the two.
    wires = defaultdict(dict)
    parents = {}

    def root(v):
        while v in parents:
            v = parents[v]
        return v

    for k, points in enumerate(cuts):
        for end in points[:2]:
            for _, other, point in nearby(end, tolerance):
                if k != other:
                    cuts[other].append(point)
                    a, b = root((k, end)), root((other, point))
                    if a != b:
                        parents[b] = a
                        wires[k, end][other, point] = None
                        wires[other, point][k, end] = None
    for k, points in enumerate(cuts):
        axis, _, _, _, handle = segments[k]
        ordered = sorted(set(points), key=lambda p: p[axis])
        for a, b in zip(ordered, ordered[1:]):
            ref = Mark(sheet, *a, "导线", handle)
            wires[k, a][k, b] = wires[k, b][k, a] = ref

    seen = set()
    for start in list(anchors):
        if start in seen:
            continue
        component = []
        queue = deque([start])
        seen.add(start)
        while queue:
            v = queue.popleft()
            component.append(v)
            for w in wires[v]:
                if w not in seen:
                    seen.add(w)
                    queue.append(w)
        devices = [v for v in component if v in anchors]
        if len(devices) < 2 or any(len(anchors[v]) != 1 for v in devices):
            continue

        def kind_at(v):
            return graph.nodes[anchors[v][0]]["kind"]

        # Grids and closed outlines have no unique spanning path.
        if sum(len(wires[v]) for v in component) != 2 * (len(component) - 1):
            continue
        roots = [v for v in devices if kind_at(v) in SOURCES]
        origin = (
            roots[0]
            if roots
            else next((v for v in devices if kind_at(v) not in LOADS), start)
        )
        uncertain = len(roots) != 1 or any(k in ambiguous for k, _ in component)
        todo = [(origin, None, ())]
        walked = {origin}
        pairs = []
        while todo:
            v, parent, evidence = todo.pop()
            if v in anchors:
                if parent is not None:
                    if (
                        kind_at(parent) in LOADS
                        or kind_at(v) in SOURCES
                        or not evidence
                    ):
                        uncertain = True
                    pairs.append((anchors[parent][0], anchors[v][0], evidence))
                parent, evidence = v, ()
            for w, ref in wires[v].items():
                if w not in walked:
                    walked.add(w)
                    todo.append((w, parent, evidence + (ref,) if ref else evidence))
        for a, b, refs in pairs:
            graph.edge(
                a,
                b,
                "导线方向或接点待核" if uncertain else "单电源 · 连续导线与端点投影",
                *refs,
                status="pending" if uncertain else "inferred",
            )
    return True
