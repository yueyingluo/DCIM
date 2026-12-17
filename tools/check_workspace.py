"""Run with python -m tools.check_workspace using a fresh offline browser profile."""

import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    t = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    t.on("pageerror", lambda e: errors.append(str(e)))
    t.set_default_timeout(20000)
    t.goto((Path(__file__).resolve().parents[1] / "demo/DrawingDesk.html").as_uri())
    t.wait_for_selector(".drawing")

    def action(name):
        t.get_by_role("button", name=name, exact=True).first.click()

    def selectnode(key):
        t.locator(".inventory input").fill(key)
        t.locator(".tlist button").first.click()
        t.locator(".inventory input").fill("")

    action("拓扑解析")
    t.wait_for_selector(".station")
    action("全项目分支")
    action("返回链路")
    action("柜体级")
    action("回路级")
    action("系统级")
    action("原图解析")
    t.locator('.cadTools button[title="整张图"]').click()
    t.locator(".tbar button").nth(2).click()
    action("确认连接")
    action("撤销复核")
    t.wait_for_selector("text=撤销复核", state="detached")
    action("重新选择对象")
    t.locator(".fix select").nth(1).select_option(value="M1-F2-IT01 / RPPA-08A")
    action("保存并重新校验")
    action("撤销复核")
    t.wait_for_selector("text=撤销复核", state="detached")
    action("项目拓扑")
    selectnode("01AN-12A-1")
    action("追踪供电")
    action("模拟此设备退出")
    assert "16 个" in t.locator(".alertLine").first.inner_text()
    action("结束模拟")
    t.locator(".factTitle button").click()
    t.locator(".fix input").first.fill("出线测试")
    t.locator(".fix select").select_option(label="分闸")
    action("保存并重新校验")
    t.wait_for_selector('.factTitle:has-text("出线测试")')
    assert not t.locator(".station").count()
    t.reload()
    t.wait_for_selector(".drawing")
    action("供电分析")
    selectnode("出线测试")
    assert "出线测试" in t.locator(".factTitle").inner_text()
    action("恢复识别值")
    t.wait_for_selector(".station")
    action("添加连接")
    t.locator(".fix select").nth(1).select_option(value="M1-F2-IT01 / RPPA-02A")
    action("保存并重新校验")
    t.wait_for_selector('.connection:has-text("人工连接")')
    action("校对管理")
    assert "末端或列头柜多路接入 · 1" in t.locator(".checks").inner_text()
    t.locator('.checks button:has-text("撤销新增")').click()
    t.wait_for_selector('.checks button:has-text("撤销新增")', state="detached")
    action("拓扑解析")
    t.locator('.connection button[title="移除连接"]').first.click()
    t.locator('.proof:has-text("恢复")').first.click()
    t.wait_for_selector('.proof:has-text("恢复")', state="detached")
    action("图纸整理")
    action("查看此图拓扑")
    t.wait_for_selector(".cadBox")
    for i in (0, 1, 2):
        t.locator(".crumb>button").click()
        t.locator(".project").nth(i).click()
        t.wait_for_selector(".station")
        action("项目拓扑")
        t.wait_for_selector(".station")
        action("原图解析")
    action("项目拓扑")
    with t.expect_download() as download:
        action("导出拓扑")
    data = json.loads(download.value.path().read_text())
    assert len(data["withheld"]) == 34
    assert not {e["id"] for e in data["edges"]}.intersection(
        data["validation"]["pending"]
    )
    t.set_viewport_size({"width": 390, "height": 844})
    assert t.locator(".tbar").is_visible()
    assert not errors, errors
    print("Topology UI passed")
