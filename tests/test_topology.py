import unittest, json, tempfile
from pathlib import Path
from unittest.mock import patch
from fastapi import HTTPException
from backend import topo_api as api, topology as t


class TopologyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = {
            m["name"][8]: m
            for m in (json.loads(p.read_bytes()) for p in t.DATA.glob("*/meta.json"))
            if m["name"].startswith("project-")
        }
        cls.a, cls.b, cls.c = [t.analyze(cls.meta[k]) for k in "abc"]

    def test_core(self):
        core = t.analyze_core(self.meta["c"])
        self.assertEqual(len(core["sheets"]), 5)
        self.assertEqual(len(core["nodes"]), 85)
        self.assertEqual(len(core["edges"]), 88)
        self.assertEqual(
            {e["source"] for e in core["edges"] if e["status"] == "pending"},
            {"01AN-12A-4", "01AN-13A-4"},
        )
        ids = {n["id"] for n in core["nodes"]}
        self.assertTrue(ids <= {n["id"] for n in self.c["nodes"]})
        for obj in core["nodes"] + core["edges"]:
            self.assertTrue(obj["refs"])
            for ref in obj["refs"]:
                self.assertIn(ref["seq"], (16, 21, 22, 87, 98))
                self.assertTrue(ref["handle"])
        for edge in core["edges"]:
            self.assertTrue({edge["source"], edge["target"]} <= ids)

    def test_references(self):
        for k, d in zip("abc", [self.a, self.b, self.c]):
            sheets = {s["id"]: s["bounds"] for s in self.meta[k]["sheets"]}
            ids = {n["id"] for n in d["nodes"]}
            self.assertEqual(len(d["edges"]), len({e["id"] for e in d["edges"]}))
            for e in d["edges"]:
                self.assertTrue({e["source"], e["target"]} <= ids)
                if e["cross"]:
                    self.assertGreater(len({r["sheet"] for r in e["refs"]}), 1)
            for item in d["nodes"] + d["edges"]:
                self.assertTrue(item["refs"])
                for ref in item["refs"]:
                    l, u, r, b = sheets[ref["sheet"]]
                    self.assertTrue(
                        l <= ref["x"] <= r and u <= ref["y"] <= b and ref["handle"]
                    )

    def test_layouts(self):
        self.assertEqual(sum(e["status"] == "matched" for e in self.a["edges"]), 3)
        self.assertEqual(sum(n["kind"] == "UPS" for n in self.a["nodes"]), 62)
        self.assertEqual(
            sum(n["attrs"].get("用途") == "馈线" for n in self.b["nodes"]), 70
        )
        self.assertEqual(sum(n["kind"] == "市电" for n in self.b["nodes"]), 12)
        self.assertEqual(len(self.b["rules"]), 6)

    def test_states(self):
        self.assertEqual(
            [
                "".join("1" if v == "合闸" else "0" for v in row["states"])
                for row in self.c["modes"]
            ],
            ["10001", "00101", "01001", "10100", "10010", "01010"],
        )
        nodes = {n["id"]: n["attrs"] for n in self.c["nodes"]}
        self.assertEqual(
            [
                nodes[k]["正常状态"]
                for k in ["1AH02A", "1AH04A", "1AH12A", "2AH04B", "2AH02B"]
            ],
            ["合闸", "分闸", "分闸", "分闸", "合闸"],
        )
        self.assertEqual(nodes["01AN-12A-1"]["正常状态"], "未知")

    def test_paths(self):
        edges = {e["id"] for e in self.c["edges"] if e["status"] != "pending"}
        dest = "M1-F2-IT01 / RPPA-01A"
        path = [
            "市电1A",
            "1AH01A",
            "1AH02A",
            "10kV · A",
            "1AH05A",
            "1AK-01A",
            "1TR-01A",
            "01AN-01A",
            "主母线 · A",
            "01AN-04A-1",
            "01UPS-01A",
            "01AN-04A-2",
            "UPS 母线 · A",
            "01AN-12A-1",
            dest,
        ] + [dest + " / " + s for s in ["进线", "母线", "Q01", "机柜01"]]
        for a, b in zip(path, path[1:]):
            self.assertIn(a + "→" + b, edges)
        uncertain = {e["source"] for e in self.c["edges"] if e["status"] == "pending"}
        self.assertEqual(
            {x for x in uncertain if x.startswith("01AN")},
            {"01AN-" + num + side + "-4" for num in ["12", "13"] for side in "AB"},
        )
        self.assertEqual(
            sum(
                n["kind"] == "微型断路器" and n["attrs"].get("区域") == "M1-F2-IT01"
                for n in self.c["nodes"]
            ),
            16 * 22,
        )

    def test_excluded(self):
        self.assertFalse(
            t.build(
                {"key": "a", "sheets": [{"category": "配电系统图", "excluded": True}]},
                [],
            )["nodes"]
        )

    def test_review(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(
            api, "DATA", Path(tmp)
        ), patch.object(api, "project", return_value={"revision": 1}), patch.object(
            api, "compute", return_value=self.c
        ):
            (Path(tmp) / "demo").mkdir()
            edge = next(e["id"] for e in self.c["edges"] if e["status"] == "pending")
            for a in ["accept", "reject", "reset"]:
                result = api.review(
                    "demo", api.Decision(edge=edge, action=a, revision=1)
                )
                self.assertEqual(result, {} if a == "reset" else {edge: a})
            with self.assertRaises(HTTPException):
                api.review("demo", api.Decision(edge=edge, action="accept", revision=0))

    def test_conflicting_source_tags(self):
        c = self.c
        self.assertEqual(len(c["sheets"]), 51)
        self.assertEqual(len(c["schedule"]), 124)
        self.assertEqual(len([n for n in c["nodes"] if n["kind"] == "UPS"]), 64)
        edges = {e["id"]: e["status"] for e in c["edges"]}
        for seq, number in [(44, "08"), (48, "10")]:
            self.assertEqual(edges[f"02AN-04A-01 · 图{seq}→{number}UPS-01A"], "pending")
            self.assertNotIn(f"02AN-04A-01→{number}UPS-01A", edges)
        self.assertEqual(edges["4AH08B→4AK-10B"], "pending")
        self.assertNotIn("4AH08B→4TR-10B", edges)
        self.assertEqual(sum(e["status"] == "pending" for e in c["edges"]), 34)
        self.assertEqual(sum(e["status"] == "pending" for e in self.b["edges"]), 8)
        self.assertTrue(any(n["kind"] == "整流器" for n in self.b["nodes"]))

    def test_overlay_survives_revision(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(
            api, "DATA", Path(tmp)
        ), patch.object(
            api, "project", return_value={"revision": 2}
        ) as project, patch.object(
            api, "compute", return_value=self.c
        ):
            (Path(tmp) / "demo").mkdir()
            draft = dict(
                revision=2,
                version=0,
                devices={"01AN-12A-1": dict(name="测试", kind="断路器", state="分闸")},
                connections=[
                    dict(source="01AN-12A-1", target="01AN-12A-2", direction="forward")
                ],
                actions={},
            )
            api.update_changes("demo", api.Changes(**draft))
            with self.assertRaises(HTTPException) as err:
                api.update_changes("demo", api.Changes(**draft))
            self.assertEqual(err.exception.status_code, 409)
            project.return_value = {"revision": 3}
            self.assertEqual(api.get("demo")["changes"]["devices"], draft["devices"])
            draft.update(revision=3, version=1)
            draft["connections"][0]["target"] = "01AN-12A-1"
            with self.assertRaises(HTTPException) as err:
                api.update_changes("demo", api.Changes(**draft))
            self.assertEqual(err.exception.status_code, 422)

    def test_battery_and_dc(self):
        edges = {e["id"] for e in self.c["edges"]}
        self.assertIn("直流屏 / QF1→直流屏 / ATS", edges)
        self.assertIn("直流屏 / +HM→直流屏 / DH1", edges)
        self.assertIn("CB-01UPS-01A / 总开关→01UPS-01A", edges)
        self.assertEqual(
            sum(n["kind"] == "熔断器式负荷开关" for n in self.c["nodes"]), 94
        )
        self.assertEqual(sum("待核" in n["attrs"] for n in self.c["nodes"]), 30)
