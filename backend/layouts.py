"""Recognizers for paired UPS cabinets and sectionalized utility switchgear."""

import re
from .topology import near, Mark, Page


def paired_ups(g, pg, ties):

    voltage = pg.first(r"0\.415kV.*")
    transformer = pg.first(r"DC1-LVSBR\d+-TX-\d+")
    main = pg.first(r"DC1-LVSBR\d+-PMD\d+-LV01")
    if not (voltage and main and transformer):
        return
    prefix = main.text[:-4]
    acbs = pg.find("ACB")
    incomers = [
        a for a in acbs if 0 < a.x - main.x < 3250 and abs(a.y - voltage.y - 4370) < 280
    ]
    if len(incomers) != 1:
        return
    inc = incomers[0]
    cap = near(pg.find(r"[\d.]+MVA"), transformer, 3500, 900)
    tx = g.node(transformer.text, "变压器", transformer, cap, 容量=cap and cap.text)
    cabinet = g.node(main.text, "空气断路器", main, inc, 用途="进线", 型号=inc.text)
    bus = g.node(prefix + "母线", "母线", voltage, 参数=voltage.text)
    g.edge(tx, cabinet, "变压器与低压进线柜")
    g.edge(cabinet, bus, "进线开关接低压母线")
    port = pg.first(prefix + "LV02")
    remote = pg.first(r"(?:TO|FROM) DC1-LVSBR\d+-PMD\d+-LV02")
    if port and remote and pg.first("LV Bus Coupler"):
        breaker = near(
            [a for a in pg.find("LBS|ACB") if abs(a.y - inc.y) < 150], port, 1350
        )
        if breaker:
            key = g.node(
                port.text,
                "负荷开关" if breaker.text == "LBS" else "空气断路器",
                port,
                breaker,
                remote,
                用途="母联",
                型号=breaker.text,
            )
            g.edge(bus, key, "母联柜", direction="both")
            ties[key] = remote
    # Some DXF exports contain overlapping copies of the same cabinet text.
    cabinets = {
        (m.text, round(m.x), round(m.y)): m for m in pg.find(prefix + r"UPS\d+")
    }
    for ups in cabinets.values():
        um = pg.first(prefix + "UM" + ups.text[-2:])
        if not um or not 3700 < um.x - ups.x < 4350:
            continue
        pair = sorted(
            [a for a in acbs if 0 < a.x - um.x < 1800 and a.y < um.y], key=lambda m: m.y
        )
        if len(pair) != 2:
            continue
        labels = [
            near(pg.find(pattern), m, 2100, 1820)
            for m, pattern in zip(pair, ["UPS Input", "UPS Ou(?:t)?put"])
        ]
        if not all(labels):
            continue
        kva = near(pg.find(r"UPS [\d.]+KVA"), ups, 2000)
        uid = g.node(ups.text, "UPS", ups, kva, 容量=kva and kva.text)
        ids = []
        for br, role, name in zip(pair, labels, ["输入", "输出"]):
            rating = near(pg.find(r"\d+A"), br, 250, 750)
            ids.append(
                g.node(
                    um.text + " / " + name,
                    "空气断路器",
                    br,
                    role,
                    um,
                    rating,
                    柜号=um.text,
                    用途="UPS " + name,
                    额定电流=rating and rating.text,
                )
            )
        g.edge(bus, ids[0], "UPS 输入分支")
        g.edge(ids[0], uid, "同编号 UM 与 UPS 相邻柜，输入标注")
        g.edge(uid, ids[1], "同编号 UM 与 UPS 相邻柜，输出标注")


def split_bus(g, pg):

    group = pg.first("第.+组 市电段")
    rule = pg.first("市电、母联三合二")
    feeds = sorted(pg.find(r"市电电源 #\d+"), key=lambda m: m.x)
    labels = sorted(pg.find("10kV II?段 1250A"), key=lambda m: m.x)
    if not group or not rule or len(feeds) != 2 or len(labels) != 2:
        return
    bars = sorted(
        (l, r, y, h)
        for l, r, y, h in pg.bars
        if r - l > 18000 and abs(y - labels[0].y) < 800
    )
    if len(bars) != 2 or bars[0][1] >= bars[1][0]:
        return
    g.rules.append(rule.ref())
    buses = []
    for feed, label, (l, r, y, h) in zip(feeds, labels, bars):
        if not l < label.x < r or not l < feed.x < r:
            continue

        def switches(lo, hi, rating):
            for m in pg.find("VCB"):
                a = near(pg.find(rating), m, 800, 1250)
                if l < m.x < r and lo < m.y - y < hi and a:
                    yield m, a

        upstream = list(switches(-5800, -3000, "1250A"))
        if len(upstream) != 1:
            continue
        br, current = upstream[0]
        if abs(br.x - feed.x) > 2500:
            continue
        src = g.node(feed.text, "市电", feed, group, 电压="10kV")
        inc = g.node(
            feed.text + " / 进线",
            "真空断路器",
            br,
            current,
            rule,
            额定电流=current.text,
            型号="VCB",
        )
        bar = Mark(pg.sheet, (l + r) / 2, y, "母线线段", h)
        bus = g.node(
            group.text + " " + label.text.split()[1],
            "母线",
            label,
            bar,
            参数=label.text,
        )
        buses.append(bus)
        g.edge(src, inc, "市电与同段唯一进线断路器")
        g.edge(inc, bus, "对应母线线段")
        for i, (m, a) in enumerate(
            sorted(switches(600, 1950, "630A"), key=lambda z: z[0].x), 1
        ):
            out = g.node(
                bus + f" / Q{i:02d}",
                "真空断路器",
                m,
                a,
                用途="馈线",
                额定电流=a.text,
                编号来源="按段内列序生成",
            )
            g.edge(bus, out, "母线跨度内的 630A 出线列", bar, m)
    if len(buses) == 2:
        start = bars[0][1]
        end = bars[1][0]
        y = bars[0][2]

        def middle(kind):
            marks = [
                m
                for m in pg.find(kind)
                if start - 1200 < m.x < end + 2400 and 2000 < m.y - y < 3100
            ]
            return marks[0] if len(marks) == 1 else None

        cb, iso = middle("VCB"), middle("隔离手车")
        if cb and iso:
            a = g.node(group.text + " / 母联", "真空断路器", cb, rule, 用途="母联")
            b = g.node(group.text + " / 隔离", "隔离开关", iso, rule, 用途="隔离手车")
            for src, dst in zip([buses[0], a, b], [a, b, buses[1]]):
                g.edge(src, dst, rule.text, direction="both")


def layouts(g, eligible, items):

    from .auxiliary import auxiliary

    aux = []
    used = []
    ties = {}
    texts = [
        e
        for e in items
        if len(e) > 3
        and re.fullmatch(
            r"\d[AB]-TR1(?:-UPS?11)?|第.+组 市电段|DC1-LVSBR\d+-PMD\d+-LV01", e[3]
        )
    ]
    for s in eligible:
        l, t, r, b = s["bounds"]
        if not any(l < e[2][0] < r and t < e[2][1] < b for e in texts):
            continue
        pg = Page(s, items)
        mark = pg.first(r"\d[AB]-TR1(?:-UPS?11)?")
        if mark and (pg.first("低压进线总开关") or pg.first("整流器")):
            aux.append((mark.text.split("-UP")[0], pg))
        before = len(g.edges)
        paired_ups(g, pg, ties)
        split_bus(g, pg)
        if len(g.edges) > before:
            used.append(s["id"])
    for key, m in ties.items():
        target = m.text.split()[-1]
        if (
            m.text.startswith("TO ")
            and target in ties
            and ties[target].text == "FROM " + key
        ):
            g.edge(
                key,
                target,
                "TO 与 FROM 双向核对母联柜号",
                m,
                ties[target],
                status="matched",
                direction="both",
            )
    auxiliary(g, aux)
    return list(dict.fromkeys(used + [pg.sheet["id"] for _, pg in aux]))
