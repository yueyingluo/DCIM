import collections, json, unittest, tempfile
from pathlib import Path
from itertools import combinations
from unittest.mock import patch
from fastapi import HTTPException
from backend import main, store
from backend.sheets import overlap, frames


class ReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.projects = {
            m["name"]: m
            for m in [
                json.loads(p.read_bytes()) for p in store.DATA.glob("*/meta.json")
            ]
        }

    def test_samples(self):
        for name, count in [
            ("project-a.dxf", 19),
            ("project-b.dwg", 32),
            ("project-c.dwg", 63),
        ]:
            sheets = self.projects[name]["sheets"]
            self.assertEqual(count, len(sheets))
            self.assertEqual(count, len(set(s["seq"] for s in sheets)))
            self.assertTrue(all(s["title"] and s["textCount"] > 0 for s in sheets))
            self.assertTrue(
                all(
                    overlap(a["bounds"], b["bounds"]) < 5
                    for a, b in combinations(sheets, 2)
                )
            )

    def test_catalog(self):
        p = self.projects["project-c.dwg"]
        self.assertEqual(
            (len(p["catalog"]), len(p["missing"]), p["stats"]["tables"]), (107, 44, 258)
        )
        self.assertEqual(sum(s["category"] == "配电系统图" for s in p["sheets"]), 51)
        self.assertIn(
            "目录", next(s for s in p["sheets"] if s["seq"] == 94)["issues"][0]
        )

    def test_close_frames(self):
        self.assertEqual(
            len(frames([[0, 0, 100, 65], [1, 1, 101, 66], [101, 0, 201, 65]], 1)), 2
        )

    def test_review(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(
            store, "DATA", Path(tmp)
        ), patch.object(main, "DATA", Path(tmp)):
            d = self.projects["project-b.dwg"]
            key = d["key"]
            folder = Path(tmp) / key
            folder.mkdir()
            store.save(folder, d)
            review = main.Review(**d)
            review.sheets[0].approved = True
            main.update(key, review)
            self.assertTrue(store.load(key)["sheets"][0]["approved"])
            self.assertNotIn(
                "approved", json.loads((folder / "meta.json").read_bytes())["sheets"][0]
            )
            with self.assertRaises(HTTPException):
                main.update(key, main.Review(**d))

    def test_text_and_handles(self):
        v = json.loads((store.ROOT / "reports/verification.json").read_bytes())
        for row in v.values():
            self.assertEqual(row["comparisons"]["TEXT"]["differentText"], 0)
            for c in row["comparisons"].values():
                self.assertFalse(c["onlySource"])
