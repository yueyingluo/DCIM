"""Separate the LV feeder table from UPS internal wiring and its outgoing table."""

import re
from .topology import Mark, near


def at(pg, tag, dy, width=1050, height=160, dx=420):
    point = Mark(pg.sheet, tag.x + dx, tag.y + dy, "", "")
    return near(pg.text, point, width, height)


def circuits(pg, pattern):
    for tag in pg.find(pattern):
        use = at(pg, tag, 760)
        end = at(pg, tag, 1570)
        if use:
            yield tag, use, end


def low_voltage(g, pg, prefix, ports):
    tx = pg.first(prefix)
    main = pg.first(prefix + "-01")
    bar = pg.first(".*3200A铜母排.*")
    if not (tx and main and bar and pg.first("低压进线总开关")):
        return
    spec = pg.first("SCB.*KVA")
    g.node(prefix, "变压器", tx, spec, 参数=spec and spec.text)
    inlet = g.node(
        main.text, "断路器", main, pg.first("低压进线总开关"), 用途="低压进线"
    )
    bus = g.node(prefix + " / 主母线", "母线", bar, 参数=bar.text)
    g.edge(prefix, inlet, "变压器与进线柜同组")
    g.edge(inlet, bus, "低压进线总开关接铜母排")
    diesel = pg.first("室外低压柴发.*")
    if diesel:
        tag = pg.first(prefix + "-08")
        if tag and pg.first("柴发进线柜"):
            source = g.node(diesel.text, "柴油发电机", diesel)
            backup = g.node(
                tag.text, "断路器", tag, pg.first("柴发进线柜"), 用途="柴发进线"
            )
            g.edge(source, backup, "室外低压柴发引入")
            g.edge(backup, bus, "柴发进线柜接母排")
    for tag, use, end in circuits(pg, prefix + r"-0[2-7]-\d+"):
        if "母联" in use.text:
            continue
        key = g.node(
            tag.text,
            "断路器",
            tag,
            use,
            end,
            柜号=tag.text.rsplit("-", 1)[0],
            用途=use.text,
            去向=end and end.text,
        )
        g.edge(bus, key, "低压馈线同列回路")
        if use.text.startswith("UPS") and end:
            ports[prefix, use.text] = (tag, use, end)
        elif (
            end
            and re.fullmatch(r"[\w-]+", end.text, re.ASCII)
            and "备用" not in use.text
        ):
            dest = g.node(key + " / " + end.text, "出线去向", end, use, 名称=end.text)
            g.edge(key, dest, "引接配电箱与回路同列")


def ups_detail(g, pg, prefix, ports):
    name = pg.first(prefix + "-UPS?11")
    bar = pg.first(".*1250A铜母排.*")
    if not (name and bar and pg.first("整流器") and pg.first("逆变器")):
        return
    unit = g.node(
        name.text, "UPS", name, pg.first("600KVA"), 容量=pg.first("600KVA") and "600kVA"
    )

    def part(label, kind):
        return g.node(unit + " / " + label, kind, pg.first(label), 所属设备=unit)

    rect = part("整流器", "整流器")
    inv = part("逆变器", "逆变器")
    battery = part("蓄电池", "蓄电池")
    q = [None] + [part("QS" + str(i), "隔离开关") for i in range(1, 7)]
    bus = g.node(unit + " / 输出母线", "母线", bar, 参数=bar.text)
    for chain in [
        [q[1], rect, inv, q[4], unit],
        [q[2], q[4]],
        [q[3], unit],
        [battery, q[6], q[5], inv],
    ]:
        for a, b in zip(chain, chain[1:]):
            g.edge(a, b, "UPS 内部主变换、旁路或电池支路")
    for i, (role, to) in enumerate(
        [("UPS主回路", q[1]), ("UPS静态旁路", q[2]), ("UPS外部维护旁路", None)], 1
    ):
        raw = pg.first("(?:接至低压柜)?" + prefix + "-03-" + str(i))
        evidence = ports.get((prefix, role))
        if evidence and raw:
            tag, use, end = evidence
            if i == 3:
                to = pg.first(prefix + "-[AB]U11-2")
                to = to and to.text
            if to:
                yield tag, use, end, raw, to, name
    for tag, use, end in circuits(pg, prefix + r"-[AB]U1[123]-\d+"):
        cab = tag.text.rsplit("-", 1)[0]
        outgoing = g.node(
            tag.text,
            "断路器",
            tag,
            use,
            end,
            柜号=cab,
            用途=use.text,
            去向=end and end.text,
        )
        if cab.endswith("11"):
            if tag.text.endswith("-1"):
                valid = end and end.text == unit
                g.edge(
                    unit,
                    outgoing,
                    "UPS 输出与进线柜" if valid else "UPS 本体和进线表设备名不符",
                    name,
                    tag,
                    end,
                    status="inferred" if valid else "pending",
                )
            g.edge(outgoing, bus, "UPS 进线柜接输出母线")
        else:
            g.edge(bus, outgoing, "UPS 馈电柜出线列")
            if end and "备用" not in use.text:
                dest = g.node(
                    outgoing + " / " + end.text, "出线去向", end, use, 名称=end.text
                )
                g.edge(outgoing, dest, "配电箱与出线同列")


def auxiliary(g, pages):
    ports = {}
    for prefix, pg in pages:
        low_voltage(g, pg, prefix, ports)
    for prefix, pg in pages:
        candidates = list(ups_detail(g, pg, prefix, ports))
        for tag, use, end, raw, to, name in candidates:
            valid = (
                raw.text.removeprefix("接至低压柜") == tag.text
                and name.text == end.text
            )
            g.edge(
                tag.text,
                to,
                (
                    "回路和 UPS 编号一致"
                    if valid
                    else f"{use.text}标为 {tag.text}，对侧标为 {raw.text.removeprefix('接至低压柜')}，需核实"
                ),
                tag,
                use,
                end,
                raw,
                name,
                status="matched" if valid else "pending",
            )
