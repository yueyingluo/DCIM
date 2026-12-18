"""Electrical evidence extraction. A project graph is a design hypothesis, not telemetry."""

from collections import defaultdict
from dataclasses import dataclass
import gzip, json, re
from .store import DATA


@dataclass
class Mark:
    page: dict
    x: float
    y: float
    text: str
    handle: str

    def ref(self):
        p = self.page
        return dict(
            sheet=p["id"],
            seq=p["seq"],
            number=p["number"],
            x=self.x,
            y=self.y,
            text=self.text,
            handle=self.handle,
        )


class Page:
    def __init__(self, s, entries):
        self.sheet = s
        self.text = []
        self.vertical = []
        self.bars = []
        self.rings = []
        l, t, r, b = s["bounds"]
        for handle, w, pts, *extra in entries:
            x, y = pts[:2]
            if not (l <= x <= r and t <= y <= b):
                continue
            if extra:
                self.text.append(Mark(s, x, y, extra[0], handle))
                continue
            if len(pts) > 30:
                xs, ys = pts[::2], pts[1::2]
                d = max(xs) - min(xs)
                if 180 < d < 430 and abs(max(ys) - min(ys) - d) < 5:
                    self.rings.append(
                        Mark(
                            s,
                            min(xs) + d / 2,
                            min(ys) + d / 2,
                            "实心" if w > 0 else "空心",
                            handle,
                        )
                    )
            for i in range(0, len(pts) - 2, 2):
                x, y, a, b1 = pts[i : i + 4]
                if abs(a - x) < 1 and abs(y - b1) > 1100:
                    self.vertical.append((x, min(y, b1), max(y, b1), handle))
                if abs(y - b1) < 1 and abs(a - x) > 4000:
                    self.bars.append((min(x, a), max(x, a), y, handle))

    def find(self, pat):
        return [n for n in self.text if re.fullmatch(pat, n.text, re.I)]

    def first(self, pat):
        return next(iter(self.find(pat)), None)

    def symbol(self, tag):
        # Align a schedule column with long vertical conductors above the table.
        options = [
            (abs(x - tag.x - 800), x, y, b, h)
            for x, y, b, h in self.vertical
            if abs(x - tag.x - 800) < 1500
            and 8000 < y - self.sheet["bounds"][1] < 19000
            and b - y < 12000
            and b < tag.y
        ]
        if not options:
            return None
        _, x, y, b, h = min(options)
        return Mark(self.sheet, x, b, "同列导线端点", h)

    def bus(self, label):
        spans = [
            (abs(y - label.y), a, b, y, h)
            for a, b, y, h in self.bars
            if abs(y - label.y) < 750 and b > label.x - 1000
        ]
        if not spans:
            return label
        _, a, b, y, h = min(spans)
        return Mark(self.sheet, (a + b) / 2, y, "母线线段", h)


def near(tags, point, dx=1800, dy=1e9):
    return min(
        (n for n in tags if abs(n.x - point.x) < dx and abs(n.y - point.y) < dy),
        key=lambda n: abs(n.x - point.x) + 0.05 * abs(n.y - point.y),
        default=None,
    )


class Graph:
    def __init__(self):
        self.nodes = {}
        self.edges = []
        self.schedule = []
        self.rules = []
        self.modes = []
        self.roster = []

    def node(self, id, kind, mark, *others, **attrs):
        if not mark:
            return None
        if id not in self.nodes:
            self.nodes[id] = dict(
                id=id, kind=kind, attrs={}, refs=[], terminals=["in", "out"]
            )
        n = self.nodes[id]
        for m in (mark, *others):
            if m and m.ref() not in n["refs"]:
                n["refs"].append(m.ref())
        n["attrs"].update({k: v for k, v in attrs.items() if v})
        if "开关" in kind or "断路器" in kind or "隔离" in kind:
            n["attrs"].setdefault("正常状态", "未知")
        return id

    def edge(self, a, b, why, *marks, status="inferred", direction="forward"):
        if not a or not b or a not in self.nodes or b not in self.nodes:
            return
        na, nb = self.nodes[a], self.nodes[b]
        refs = [m.ref() for m in marks if m] or [na["refs"][0], nb["refs"][0]]
        for end in (na, nb):
            if end["refs"][0] not in refs:
                refs.append(end["refs"][0])
        src, dst = a + ":out", b + ":in"
        self.edges.append(
            dict(
                id=a + "→" + b,
                source=a,
                target=b,
                terminals=[src, dst],
                reason=why,
                status=status,
                direction=direction,
                refs=refs,
                cross=len({r["sheet"] for r in refs + [na["refs"][0], nb["refs"][0]]})
                > 1,
            )
        )


def operating_table(pg, normal):
    opened = pg.first("分闸")
    closed = pg.first("合闸")
    if not (normal and opened and closed):
        return []
    circles = sorted(
        [m for m in pg.rings if 0 < normal.y - m.y < 440 and m.x > normal.x],
        key=lambda m: m.x,
    )
    legend = [
        near([n for n in pg.rings if n.x < m.x], m, 2600, 450) for m in [closed, opened]
    ]
    if len(circles) != 5 or not all(legend) or legend[0].text == legend[1].text:
        return []
    return [
        ("合闸" if m.text == legend[0].text else "分闸", m, normal) for m in circles
    ]


def high(g, pg, states):
    roles = pg.find("馈线|进线隔离|电源进线|母联断路器|柴发电源进线|母联隔离|预留")
    bus = pg.first("10KV市电.*1250A.*")
    src = pg.first("引自[：:]市电.*")
    if not (bus and src):
        return
    side = src.text[-1]
    bar = g.node(
        "10kV · " + (side if src.text[-2] == "1" else src.text[-2:]),
        "母线",
        bus,
        pg.bus(bus),
        参数=bus.text,
    )
    grid = g.node(src.text[3:], "市电", src, 电压="10kV")
    gensrc = pg.first("引自[：:].*GEP.*")
    gen = g.node(gensrc.text[3:], "柴发进线", gensrc) if gensrc else None
    sw = {}
    for cabinet in pg.find(r"\dAH\d\d[AB]"):
        role = near(roles, cabinet, 1800, 1200)
        if not role:
            continue
        use = role.text
        ident = cabinet.text
        current = near(pg.find("630A|1250A"), cabinet, 1800)
        kind = "隔离开关" if "隔离" in use else "高压断路器"
        state = None
        if states and use in ["电源进线", "柴发电源进线", "母联断路器"]:
            index = {"电源进线": 0, "柴发电源进线": 1, "母联断路器": 2}[use]
            state = states[index if side == "A" else 4 - index]
        sw[use] = g.node(
            ident,
            kind,
            cabinet,
            role,
            current,
            pg.symbol(cabinet),
            *(state[1:] if state else []),
            用途=use,
            柜号=ident,
            额定电流=current and current.text,
            电压="10kV",
            正常状态=state and state[0],
        )
        # This adapter knows the column order of this operating table.
        # Expose permission only for a documented break-before-make row.
        if use == "柴发电源进线" and states and pg.sheet["number"].endswith(("-SH-01", "-SH-02")):
            for mode in g.modes:
                row = mode["states"] if side == "A" else mode["states"][::-1]
                if row[:3] == ["分闸", "合闸", "分闸"] and mode["label"].endswith("失电"):
                    g.nodes[ident]["attrs"]["失电切换"] = "允许"
                    g.nodes[ident]["refs"].append(mode["refs"][0])
                    break
        if use == "馈线":
            tx = near(pg.find(r"\dTR-\d+[AB]"), cabinet, 2000)
            cap = near(pg.find("2500kVA.*"), cabinet, 1800, 1000)
            g.edge(bar, ident, "高压母线与馈线柜同列支路", bus, cabinet, role)
            if tx:
                g.node(tx.text, "变压器", tx, cap, 参数=cap and cap.text)
                g.edge(ident, tx.text, "馈线柜用途及同列变压器编号", cabinet, tx)
        if use in ("预留", "母联断路器", "母联隔离"):
            g.edge(bar, ident, use, role, bus, direction="both")
    g.edge(grid, sw.get("进线隔离"), "市电引入与隔离柜对应")
    g.edge(sw.get("进线隔离"), sw.get("电源进线"), "隔离柜经进线断路器接主母线")
    g.edge(sw.get("电源进线"), bar, "电源进线柜接母线")
    g.edge(gen, sw.get("柴发电源进线"), "应急电源引入")
    g.edge(sw.get("柴发电源进线"), bar, "应急进线，正常状态由运行表决定")


def low(g, pg, feeders):
    main = pg.first("主铜母线")
    u = pg.first("U电铜母线")
    cabs = pg.find(r"\d{2}AN-\d+[AB]")
    circuits = pg.find(r"\d{2}AN-\d+[AB]-\d+")
    if not cabs:
        return
    side = cabs[0].text[-1]
    if cabs[0].text[:2] != "01":
        side = cabs[0].text[:2] + side
    mainid = "主母线 · " + side
    uid = "UPS 母线 · " + side
    for name, m in [(mainid, main), (uid, u)]:
        if m:
            g.node(name, "母线", m, pg.bus(m), 电压="0.4kV")
    models = pg.find(r"(?:ACB|MCCB)\d+H/\dP")

    def switch(key, tag, use):
        model = near(models, tag, 1800)
        symbol = pg.symbol(tag)
        kind = (
            "隔离开关"
            if "隔离" in use
            else (
                "塑壳断路器"
                if model and model.text.startswith("MCCB")
                else "空气断路器" if model else "开关"
            )
        )
        ratings = {}
        if model:
            for j, title in enumerate(["额定电流", "脱扣器额定电流", "长延时整定"], 1):
                v = near(
                    pg.find(r"\d+"),
                    Mark(pg.sheet, model.x + 800, model.y + j * 800, "", ""),
                    900,
                    100,
                )
                if v:
                    ratings[title] = v
        return g.node(
            key,
            kind,
            tag,
            model,
            symbol,
            *ratings.values(),
            **{k: v.text + "A" for k, v in ratings.items()},
            用途=use,
            柜号=key.rsplit("-", 1)[0] if key.count("-") == 2 else key,
            型号=model and model.text,
            电压="0.4kV",
        )

    tx = pg.first(r"\dTR-\d+[AB]")
    if tx:
        src = pg.first(r"\dAH\d+[AB]")
        ak = pg.first(r"\dAK-\d+[AB]")
        if (
            src
            and ak
            and src.text in g.nodes
            and tx.text in g.nodes
            and any(e["source"] == src.text and e["target"] == tx.text for e in g.edges)
        ):
            # Replace the simplified high voltage view with the detailed series switch.
            g.edges = [
                e for e in g.edges if (e["source"], e["target"]) != (src.text, tx.text)
            ]
            g.node(ak.text, "负荷开关", ak, pg.first("负荷开关"), src, 柜号=ak.text)
            g.edge(
                src.text,
                ak.text,
                "低压图标明高压电源引自该柜，变压器编号相符",
                src,
                ak,
                tx,
                status="matched",
            )
            g.edge(ak.text, tx.text, "变压器馈线柜与变压器", ak, tx)
        g.node(tx.text, "变压器", tx, pg.first("2500kVA.*"))
        if src and ak and ak.text not in g.nodes:
            upstream = [
                e for e in g.edges if e["target"] == tx.text and "AH" in e["source"]
            ]
            g.node(ak.text, "负荷开关", ak, src, 柜号=ak.text)
            if len(upstream) == 1:
                old = upstream[0]
                g.edges.remove(old)
                g.edge(
                    old["source"],
                    ak.text,
                    f"高压图为 {old['source']}，低压引自 {src.text}，柜号冲突",
                    src,
                    ak,
                    tx,
                    status="pending",
                )
            g.edge(ak.text, tx.text, "变压器馈线柜与变压器", ak, tx)
        for tag in cabs:
            use = near(
                pg.find("电 *源 *进 *线|母 *联|UPS手动维护旁路|母联隔离"),
                tag,
                1700,
                2000,
            )
            if not use:
                continue
            label = use.text.replace(" ", "")
            key = switch(tag.text, tag, label)
            if label == "电源进线":
                g.edge(tx.text, key, "变压器低压侧进线", tx, use, tag)
                g.edge(key, mainid, "进线列接主铜母线")
            elif "母联" in label:
                g.edge(mainid, key, "低压母联支路", use, tag, direction="both")
            elif "旁路" in label:
                g.edge(mainid, key, "维修旁路入口", direction="both")
                g.edge(key, uid, "维修旁路出口，正常状态未指定", direction="both")
    for tag in circuits:
        key = tag.text
        use = near(pg.find("UPS输入|UPS输出|备用|服务器机房.*"), tag, 1350, 2000)
        if not use:
            continue
        name = use.text
        conflict = tag.text[:2] != cabs[0].text[:2]
        if conflict:
            key += f" · 图{pg.sheet['seq']}"
        switch(key, tag, name)
        g.node(key, "开关", use)
        if name.startswith("UPS"):
            # Only bind the paired UPS if its index and adjacency agree.
            # Pair an input/output cabinet with the following UPS cabinet, including mirrored B layouts.
            wanted = int(key.split("-")[1][:2]) // 2 - 1
            ups = next(
                (
                    m
                    for m in pg.find(cabs[0].text[:2] + r"UPS-\d+[AB]")
                    if int(m.text[6:-1]) == wanted
                    and m.text[-1] == key.split("-")[1][-1]
                    and abs(m.x - tag.x) < 14500
                ),
                None,
            )
            if not ups:
                continue
            kva = near(pg.find("600KVA"), ups, 2000, 5000)
            g.node(ups.text, "UPS", ups, kva, 容量=kva and kva.text, 方向="输入 → 输出")
            status = "pending" if conflict else "inferred"
            warning = f"回路 {tag.text} 与所在柜段 {cabs[0].text[:2]}AN 不符"
            if conflict:
                g.node(key, "开关", cabs[0], 识别="柜段冲突")
            if name == "UPS输入":
                g.edge(mainid, key, "主铜母线接 UPS 输入开关")
                g.edge(
                    key,
                    ups.text,
                    warning if conflict else "输入回路与相邻 UPS 柜",
                    tag,
                    use,
                    ups,
                    status=status,
                )
            else:
                g.edge(
                    ups.text,
                    key,
                    warning if conflict else "UPS 输出回路",
                    ups,
                    use,
                    tag,
                    status=status,
                )
                g.edge(key, uid, "输出回路接 U 电铜母线")
        else:
            g.edge(uid, key, "U 电铜母线接出线开关", u, tag, use)
            dest = near(pg.find("RPPA-\\d+[AB]"), tag, 1150, 1800)
            if dest and name != "备用":
                g.node(key, "开关", dest, 去向=dest.text)
                feeders[key] = (tag, dest, name.replace("服务器机房", ""))


def schedules(g, tables, templates, feeders, *, stop_at_cabinet=False):
    groups = defaultdict(list)
    for table in tables:
        for tag in sorted(table.find(r"\d{2}AN-\d+[AB]-\d+"), key=lambda m: m.y):
            row = sorted(
                [m for m in table.text if m.x > tag.x and abs(m.y - tag.y) < 85],
                key=lambda m: m.x,
            )
            dest = next((m for m in row if m.text.startswith("RPPA-")), None)
            if dest:
                groups[tag.text].append((tag, dest, row))
    by_room = defaultdict(list)
    for template in templates:
        master = template.first("以下表格.*按列头柜.*")
        if not master:
            continue
        rooms = template.find("M1-F.*")
        for m in template.find(r"RPPA-\d+[AB]"):
            roommark = near([n for n in rooms if n.x < m.x], m, 3000, 110)
            if roommark:
                by_room[roommark.text, m.text].append((m, roommark, master, template))
                g.roster.append(
                    dict(
                        room=roommark.text,
                        cabinet=m.text,
                        refs=[roommark.ref(), m.ref()],
                    )
                )
    expanded = set()
    for key, (tag, dest, room) in sorted(feeders.items()):
        matches = groups[key]
        code = dest.text
        identity = room + " / " + code
        refs = [tag, dest]
        evidence = [m for a, b, row in matches for m in (a, b)]
        local = by_room[room, code]
        master = local[0][2] if local else None
        template = local[0][3] if local else None
        if len(local) == 1:
            refs.extend(local[0][:2])
        valid = len(matches) == 1 and matches[0][1].text == code
        reason = (
            "出线列与干线表同一回路、同一去向"
            if valid
            else (
                "干线表同号多去向"
                if len(matches) > 1
                else "干线表与出线列不符" if matches else "干线表缺少对应回路"
            )
        )
        if not valid:
            evidence.extend(
                m
                for rows in groups.values()
                for a, b, row in rows
                if b.text == code and a.text != key and a.text[:2] == key[:2]
                for m in (a, b)
            )
        if not stop_at_cabinet and (len(local) != 1 or not master):
            valid = False
            reason += "；模板归属待核"
        g.node(identity, "列头柜", dest, *refs[2:], 区域=room, 编号=code, 回路=key)
        if valid:
            g.node(identity, "列头柜", *evidence)
        g.edge(
            key,
            identity,
            reason,
            *refs,
            *evidence,
            status="matched" if valid else "pending",
        )
        g.schedule.append(
            dict(
                circuit=key,
                destination=code,
                room=room,
                rows=[
                    dict(
                        values=[a.text] + [v.text for v in row], refs=[a.ref(), b.ref()]
                    )
                    for a, b, row in matches
                ],
            )
        )
        if len(local) != 1 or not master:
            continue
        if identity in expanded or len(template.find("MCCB630/3P")) != 1:
            continue
        expanded.add(identity)
        inc = template.first("MCCB630/3P")
        if not inc:
            continue
        inlet = identity + " / 进线"
        bus = identity + " / 母线"
        g.node(
            inlet,
            "塑壳断路器",
            inc,
            master,
            local[0][0],
            型号=inc.text,
            柜号=code,
            区域=room,
        )
        g.node(
            bus,
            "母线",
            template.bus(Mark(template.sheet, inc.x, inc.y + 4300, "", inc.handle)),
            master,
            柜号=code,
            区域=room,
        )
        g.edge(identity, inlet, "按清单实例化进线", master, local[0][0], inc)
        g.edge(inlet, bus, "列头柜进线接母线")
        for i, m in enumerate(
            sorted(template.find(r"MCBN \d+A [13]P"), key=lambda n: n.x), 1
        ):
            out = near(template.find(r"机柜\d+|备用"), m, 1100)
            if not out:
                continue
            q = identity + f" / Q{i:02d}"
            g.node(
                q,
                "微型断路器",
                m,
                out,
                local[0][0],
                型号=m.text,
                用途=out.text,
                柜号=code,
                区域=room,
                编号来源="按模板列序生成",
            )
            g.edge(bus, q, "模板母线分支", master, m, out)
            if out.text != "备用":
                target = identity + " / " + out.text
                g.node(
                    target,
                    "末端负载",
                    out,
                    local[0][0],
                    区域=room,
                    柜号=code,
                    范围="模板出线位置，机柜资产待核",
                )
                g.edge(q, target, "同列机柜去向", m, out)


def build(meta, items, *, stop_at_cabinet=False):
    eligible = [
        s
        for s in meta["sheets"]
        if s["category"] == "配电系统图" and not s.get("excluded")
    ]
    wanted = [
        f"{prefix}-{i:02}"
        for prefix, last in [("SH", 5), ("SC", 3), ("SL", 32), ("SP", 7), ("SY", 5)]
        for i in range(1, last + 1)
    ]
    pages = {}
    for k in wanted:
        matches = [s for s in eligible if s["number"].endswith("-" + k)]
        if len(matches) == 1:
            pages[k] = Page(matches[0], items)
    graph = Graph()
    feeders = {}
    if pages:
        states = []
        if "SH-01" in pages:
            pg = pages["SH-01"]
            for label in sorted(pg.find(".*市电正常|.*市电失电"), key=lambda m: m.y):
                row = operating_table(pg, label)
                if row:
                    graph.modes.append(
                        dict(
                            label=label.text,
                            states=[v for v, m, l in row],
                            refs=[label.ref()] + [m.ref() for v, m, l in row],
                        )
                    )
                if label.text.endswith("正常"):
                    states = row
        for k, pg in pages.items():
            if k.startswith("SH"):
                other = pages.get("SH-03")
                label = other and other.first(".*市电正常")
                high(
                    graph,
                    pg,
                    (
                        states
                        if k in ("SH-01", "SH-02")
                        else operating_table(other, label) if label else []
                    ),
                )
            if k.startswith("SL"):
                low(graph, pg, feeders)
            for m in pg.text:
                if "联锁" in m.text and "合闸" in m.text:
                    graph.rules.append(m.ref())
        from .dc import panel, cabinets

        if "SH-05" in pages:
            panel(graph, pages["SH-05"])
        for key, page in pages.items():
            if key.startswith("SC"):
                cabinets(graph, page)
        # Require reciprocal tags on two different sheets, including mirrored layouts.
        pointers = {}
        for k, pg in pages.items():
            if not k.startswith(("SH", "SL")):
                continue
            for ref in pg.find(r"(?:接至)+[0-9A-Z-]+[AB]"):
                remote = ref.text.replace("接至", "")
                if remote in graph.nodes:
                    for node in graph.nodes.values():
                        if (
                            node["attrs"].get("用途")
                            in ("母联", "母联隔离", "母联断路器")
                            and node["refs"][0]["sheet"] == pg.sheet["id"]
                        ):
                            pointers[node["id"]] = (remote, ref)
        for start, (end, m) in pointers.items():
            if start < end and end in pointers and pointers[end][0] == start:
                graph.edge(
                    start,
                    end,
                    "两侧图签互指，母联受开关状态约束",
                    m,
                    pointers[end][1],
                    status="matched",
                    direction="both",
                )
        schedules(
            graph,
            [pages[k] for k in ("SP-06", "SP-07") if k in pages],
            [pages[f"SP-{i:02}"] for i in range(1, 6) if f"SP-{i:02}" in pages],
            feeders,
            stop_at_cabinet=stop_at_cabinet,
        )
        for k, pg in pages.items():
            if k.startswith("SY"):
                for mark in pg.text:
                    if mark.text in graph.nodes and graph.nodes[mark.text]["kind"] in (
                        "变压器",
                        "市电",
                        "UPS",
                    ):
                        graph.node(mark.text, graph.nodes[mark.text]["kind"], mark)
    from .layouts import layouts

    used = (
        list(
            dict.fromkeys(
                r["sheet"]
                for obj in [*graph.nodes.values(), *graph.edges, *graph.roster]
                for r in obj["refs"]
            )
        )
        if graph.nodes
        else layouts(graph, eligible, items)
    )
    from .wiring import recover

    # Apply the geometry adapter per uncovered sheet. In a mixed project
    # require wire evidence before importing extra labels from schedules.
    specialized = bool(graph.nodes)
    for sheet in eligible:
        if sheet["id"] in used:
            continue
        extra = Graph()
        if not recover(extra, sheet, items):
            continue
        if specialized:
            # Mixed layouts need an independently anchored source and load.
            extra.edges = [e for e in extra.edges if e["status"] == "inferred"]
            connected = {e[k] for e in extra.edges for k in ("source", "target")}
            extra.nodes = {k: n for k, n in extra.nodes.items() if k in connected}
            if not any(n["kind"] in ("末端负载", "列头柜") for n in extra.nodes.values()):
                continue
        if extra.nodes:
            graph.nodes.update(extra.nodes)
            graph.edges.extend(extra.edges)
            used.append(sheet["id"])
    return dict(
        project=meta["key"],
        nodes=list(graph.nodes.values()),
        edges=graph.edges,
        schedule=graph.schedule,
        modes=graph.modes,
        roster=graph.roster,
        rules=graph.rules,
        sheets=used,
        scope=[s["id"] for s in eligible],
    )


def analyze(meta):
    with gzip.open(DATA / meta["key"] / "items.json.gz") as fp:
        return build(meta, json.load(fp))


# One independently auditable feeder. Other circuits on the five sheets are
# outside this study. In particular, the RPP stop point needs no rack template.
CORE_KEY = "ca175d9c9e5229c50537"
CORE_SHEETS = {"SH-01", "SL-01", "SL-02", "SC-03", "SP-06"}


def analyze_core(meta):
    if meta["key"] != CORE_KEY:
        return analyze(meta)
    return sample_branch(meta)


def sample_branch(meta):
    subset = [
        s
        for s in meta["sheets"]
        if s["number"][-5:] in CORE_SHEETS
        and not s.get("excluded")
        and s["category"] == "配电系统图"
    ]
    with gzip.open(DATA / meta["key"] / "items.json.gz") as fp:
        data = build({**meta, "sheets": subset}, json.load(fp), stop_at_cabinet=True)

    def inside(node):
        key = node["id"]
        if node["kind"] == "列头柜":
            return node["attrs"].get("回路", "").startswith("01AN-")
        return (
            key in {"10kV · A", "主母线 · A", "UPS 母线 · A", "市电1A", "1GEP-2AH12",
                    "1AH01A", "1AH02A", "1AH04A", "1AH05A", "1AH12A", "1AK-01A", "1TR-01A"}
            or key.startswith(("01AN-", "01UPS-"))
            or bool(re.match(r"CB-01UPS-0[1-4]A ", key))
        )

    data["nodes"] = [n for n in data["nodes"] if inside(n)]
    ids = {n["id"] for n in data["nodes"]}
    data["edges"] = [e for e in data["edges"] if {e["source"], e["target"]} <= ids]
    for edge in data["edges"]:
        if "01AN-03A" in (edge["source"], edge["target"]):
            edge["direction"] = "forward"
    data["boundary"] = ["1AH12A", "01AN-02A"]
    return data
