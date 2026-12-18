import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import ezdxf
from fastapi import UploadFile
from backend import geometry, main, store, topo_api, topology


class WiringTests(unittest.TestCase):
    def fixture(self, scale=1, offset=0):
        def xy(*coords):
            return [offset + v * scale for v in coords]

        self.sheet = dict(
            id="west",
            number="E-576",
            seq=7,
            category="配电系统图",
            bounds=xy(0, 0, 120, 120),
        )
        self.meta = dict(key="f" * 20, sheets=[self.sheet], revision=1)
        self.items = [
            ["s", 2 * scale, xy(11, 10), "GRID-X"],
            ["q", 2 * scale, xy(11, 32), "QF-73"],
            ["t", 2 * scale, xy(11, 65), "TR-36"],
            ["l", 2 * scale, xy(11, 96), "LOAD-B"],
            ["a", 0, xy(10, 10, 10, 50)],
            ["b", 0, xy(10, 50, 10, 96)],
        ]

    def pairs(self):
        graph = topology.build(self.meta, self.items)
        names = {n["id"]: n["attrs"]["编号"] for n in graph["nodes"]}
        self.assertEqual(graph["sheets"], ["west"])
        for e in graph["edges"]:
            self.assertTrue(any(r["text"] == "导线" for r in e["refs"]))
        return {
            (names[e["source"]], names[e["target"]], e["status"])
            for e in graph["edges"]
        }

    def test_scale_and_translation(self):
        for scale, offset in [(0.01, 2000), (1, 0), (1000, -50000)]:
            self.fixture(scale, offset)
            self.assertEqual(
                self.pairs(),
                {
                    ("GRID-X", "QF-73", "inferred"),
                    ("QF-73", "TR-36", "inferred"),
                    ("TR-36", "LOAD-B", "inferred"),
                },
            )

    def test_dxf_line_and_polyline(self):
        self.fixture()
        with tempfile.TemporaryDirectory() as tmp:
            doc = ezdxf.new()
            model = doc.modelspace()
            for _, h, (x, y), label in self.items[:4]:
                model.add_text(label, height=h).set_placement((x, -y))
            model.add_line((10, -10), (10, -50))
            model.add_lwpolyline([(10, -50), (10, -96)])
            path = Path(tmp) / "west.dxf"
            doc.saveas(path)
            self.items = geometry.read(path)["items"]
            self.assertEqual(len(self.pairs()), 3)

    def test_closed_table_is_not_a_feeder(self):
        self.fixture()
        self.items.extend([["c", 0, [10, 10, 90, 10, 90, 96, 10, 96]]])
        self.assertEqual(self.pairs(), set())

    def test_joint_and_duplicate_names(self):
        self.fixture()
        self.items.extend([["c", 0, [10, 50, 95, 50]], ["l2", 2, [92, 51], "LOAD-B"]])
        self.assertIn(("QF-73", "LOAD-B", "inferred"), self.pairs())
        graph = topology.build(self.meta, self.items)
        self.assertEqual(len(graph["nodes"]), 5)

    def test_t_and_crossing(self):
        self.fixture()
        self.items.extend(
            [
                ["c", 0, [10, 43, 95, 43]],
                ["l2", 2, [92, 44], "负载二"],
                ["x", 0, [2, 78, 90, 78]],
                ["l3", 2, [88, 78], "负载三"],
            ]
        )
        pairs = self.pairs()
        self.assertIn(("QF-73", "负载二", "inferred"), pairs)
        self.assertFalse(any("负载三" in row for row in pairs))

    def test_gap_and_multiple_sources(self):
        self.fixture()
        self.items[-1][2][1] = 55
        self.assertEqual(
            self.pairs(),
            {("GRID-X", "QF-73", "inferred"), ("TR-36", "LOAD-B", "pending")},
        )
        self.fixture()
        self.items[-3][3] = "GEN-8"
        self.assertEqual({s for _, _, s in self.pairs()}, {"pending"})

    def test_uploaded_core(self):
        self.fixture()
        with tempfile.TemporaryDirectory() as tmp, patch.object(
            store, "DATA", Path(tmp)
        ), patch.object(topology, "DATA", Path(tmp)), patch.object(
            topo_api, "DATA", Path(tmp)
        ), patch.object(
            main, "DATA", Path(tmp)
        ):
            doc = ezdxf.new()
            model = doc.modelspace()
            model.add_lwpolyline([(0, 0), (120, 0), (120, -120), (0, -120)], close=True)
            for _, h, (x, y), tag in self.items[:4]:
                model.add_text(tag, height=h).set_placement((x, -y))
            model.add_line((10, -10), (10, -96))
            path = Path(tmp) / "custom.dxf"
            doc.saveas(path)
            self.addCleanup(topo_api.scoped.cache_clear)
            self.addCleanup(topo_api.compute.cache_clear)
            with path.open("rb") as fp:
                meta = main.ingest(UploadFile(fp, filename=path.name))
            key = meta["key"]
            sheet = meta["sheets"][0]
            sheet["category"] = "配电系统图"
            updated = main.update(key, main.Review(revision=0, sheets=[sheet]))
            result = topo_api.core(key)
            self.assertEqual(len(result["edges"]), 3)
            switch = next(n for n in result["nodes"] if n["attrs"]["编号"] == "QF-73")
            topo_api.update_changes(
                key,
                topo_api.Changes(
                    revision=updated["revision"],
                    version=0,
                    devices={
                        switch["id"]: dict(name="馈线开关", kind="断路器", state="分闸")
                    },
                    connections=[],
                    actions={},
                ),
            )
            reviewed = topo_api.core(key)
            self.assertEqual(
                reviewed["changes"]["devices"][switch["id"]]["state"], "分闸"
            )
            self.assertEqual(switch["attrs"]["正常状态"], "未知")
            sheet["excluded"] = True
            main.update(key, main.Review(revision=1, sheets=[sheet]))
            self.assertFalse(topo_api.core(key)["nodes"])
