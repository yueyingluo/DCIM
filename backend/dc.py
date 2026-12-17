"""DC distribution and battery cabinet templates. Keep both poles as one logical bus."""

import re

from .topology import near


def panel(g, pg):
    ats = pg.first(r"ATS \d+A/4P")
    if not ats or not pg.first("直流屏系统图"):
        return
    prefix = "直流屏 / "

    def device(tag, kind, *others, **attrs):
        return g.node(prefix + tag, kind, pg.first(re.escape(tag)), *others, **attrs)

    transfer = g.node(prefix + "ATS", "双电源切换", ats, 参数=ats.text, 电源类型="交流")
    for i in "12":
        feed = pg.first(i + "#交流电源.*")
        if not feed:
            continue
        src = g.node(prefix + feed.text, "电源", feed, 电源类型="交流")
        rating = near(pg.find(r"\d+A/3P"), feed, 2000)
        qa = device("QA" + i, "隔离开关", rating, 参数=rating and rating.text)
        qf = device("QF" + i, "断路器", ats, 所属设备=transfer)
        g.edge(src, qa, "交流输入同列隔离开关")
        g.edge(qa, qf, "双电源进线支路")
        g.edge(qf, transfer, "ATS 两侧进线，实际选择待核")
    mk = g.node(
        prefix + "整流母线", "母线", pg.first(r"MK\+"), pg.first("MK-"), 电源类型="直流"
    )
    for m in pg.find("模块[0-9]+"):
        module = g.node(prefix + m.text, "整流器", m, 电源类型="交流转直流")
        g.edge(transfer, module, "切换后接并联模块")
        g.edge(module, mk, "模块直流侧汇流")
    battery = g.node(
        prefix + "电池组", "蓄电池", pg.first(".*AH电池组"), 电源类型="直流"
    )
    hm = device("+HM", "母线", pg.first("-HM"), pg.first(r"\+110V"), 用途="合闸母线")
    km = device("+KM", "母线", pg.first("-KM"), 用途="控制母线")
    for source, tag in [(mk, "2Q"), (battery, "6Q")]:
        q = device(
            tag,
            "断路器",
            near(pg.find("NS100N.*"), pg.first(tag), 3200) if pg.first(tag) else None,
        )
        g.edge(source, q, "直流进线")
        g.edge(q, hm, "进线接合闸母线")
    dn = device("DN", "自动调压装置", pg.first("自动调压装置"))
    g.edge(hm, dn, "合闸母线接调压装置")
    g.edge(dn, km, "调压后接控制母线")
    for mark in pg.find(r"D[HK]\d+"):
        model = near(pg.find("MCB .*"), mark, 1400, 2600)
        use = near(pg.find("10kV .*电源"), mark, 1500, 4100)
        if not model or not use:
            continue
        out = device(
            mark.text,
            "微型断路器",
            model,
            use,
            型号=model.text,
            用途=use.text,
            电源类型="直流",
        )
        g.edge(
            hm if mark.text.startswith("DH") else km, out, "直流出线表与小母线符号对应"
        )


def cabinets(g, pg):
    bar = pg.first("汇流排 .*")
    main = pg.first("熔断器式负荷开关.*")
    bank = pg.first("蓄电池组，共.*")
    link = pg.first("接至UPS主机")
    breakers = sorted(pg.find("直流断路器"), key=lambda m: m.y)
    if not (bar and main and bank and link and breakers):
        return
    ratings = pg.find(r"\d+A 3P")

    # A missing separator zero is tolerated only on a unique cabinet number.
    def canonical(key):
        return re.sub(r"UPS-0*(\d+)", r"UPS-\1", key)

    units = {n for n, node in g.nodes.items() if node["kind"] == "UPS"}
    for mark in pg.find(r"CB-\d+UPS-\d+[AB]"):
        cabinet = mark.text
        attrs = dict(柜号=cabinet, 电源类型="直流", 范围="按清单套用电池柜模板")
        bus = g.node(cabinet + " / 汇流排", "母线", bar, mark, 参数=bar.text, **attrs)
        for i, m in enumerate(breakers, 1):
            rating = near(ratings, m, 1300, 1000)
            cell = g.node(
                cabinet + f" / 电池组{i}",
                "蓄电池",
                bank,
                mark,
                m,
                编号来源="按模板支路顺序生成",
                **attrs,
            )
            q = g.node(
                cabinet + f" / 分开关{i}",
                "直流断路器",
                m,
                rating,
                mark,
                参数=rating and rating.text,
                **attrs,
            )
            g.edge(cell, q, "电池组经对应支路断路器", bank, m, mark)
            g.edge(q, bus, "直流分支汇流")
        rating = near(ratings, main, 2200, 1900)
        outlet = g.node(
            cabinet + " / 总开关",
            "熔断器式负荷开关",
            main,
            mark,
            rating,
            link,
            参数=rating and rating.text,
            **attrs,
        )
        g.edge(bus, outlet, "汇流排接直流总开关")
        matches = [n for n in units if canonical(n) == canonical(cabinet[3:])]
        if len(matches) == 1:
            g.edge(
                outlet,
                matches[0],
                "电池柜清单与 UPS 编号唯一对应",
                mark,
                link,
                status="matched",
            )
        else:
            g.nodes[outlet]["attrs"]["待核"] = "未找到唯一 UPS 主机"
