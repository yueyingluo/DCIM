"""Read-only GLM review. No provider or credentials needed."""

import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend import glm, topo_api

PNG = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC"
    "AAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="
)


class TestGLM(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, DCIM_GLM_ENABLED="1", SILICONFLOW_API_KEY="test")
        env.start()
        self.addCleanup(env.stop)
        self.task = glm.Inspection(device="Q1", revision=5, version=3, images=[PNG])
        self.graph = {
            "nodes": [{"id": "Q1", "attrs": {"正常状态": "未知"}}],
            "edges": [{
                "source": "Q1", "target": "R", "status": "pending", "id": "E",
                "refs": [{"seq": 22, "text": "Q1"}],
            }],
        }

    @patch.object(glm, "complete")
    def test_disable_is_enforced_by_server(self, call):
        for flag, key in [("", "test"), ("0", "test"), ("true", "test"), ("1", "")]:
            with patch.dict(os.environ, DCIM_GLM_ENABLED=flag, SILICONFLOW_API_KEY=key):
                self.assertFalse(glm.available())
                with self.assertRaises(HTTPException) as err:
                    topo_api.inspect_region(topo_api.CORE_KEY, self.task)
                self.assertEqual(err.exception.status_code, 403)
        call.assert_not_called()

    @patch.object(glm, "complete")
    def test_device_draft_only(self, call):
        call.return_value = '建议\n```json\n{"state":"合闸","verdict":"待核","evidence":"见表"}\n```'
        self.assertEqual(glm.inspect(self.task, self.graph).state, "合闸")
        self.assertEqual(self.graph["nodes"][0]["attrs"]["正常状态"], "未知")
        self.graph["nodes"][0]["attrs"] = {}
        self.assertEqual(glm.inspect(self.task, self.graph).state, "")

    @patch.object(glm, "complete")
    def test_pending_cannot_be_cleared(self, call):
        call.return_value = '{"verdict":"一致","evidence":"编号匹配","name":"其他"}'
        self.task.edge = "E"
        self.task.images.append(PNG)
        result = glm.inspect(self.task, self.graph)
        self.assertEqual(result.verdict, "待核")
        self.assertEqual(result.name, "")
        self.assertEqual(self.graph["edges"][0]["status"], "pending")
        self.assertEqual(len(call.call_args.args[0]), 3)

    @patch.object(glm, "complete")
    def test_reject_invalid_inputs(self, call):
        for fields in [{"device": "missing"}, {"images": ["https://example.invalid"]},
                       {"edge": "E"}, {"images": [PNG, PNG], "edge": "missing"}]:
            with self.assertRaises(HTTPException) as err:
                glm.inspect(self.task.model_copy(update=fields), self.graph)
            self.assertEqual(err.exception.status_code, 422)
        call.assert_not_called()

    @patch.object(glm, "complete")
    def test_failure_does_not_poison_next_request(self, call):
        call.side_effect = [TimeoutError(), "{}", '{"verdict":"待核","evidence":"图纸模糊"}']
        for status in [504, 502]:
            with self.assertRaises(HTTPException) as err:
                glm.inspect(self.task, self.graph)
            self.assertEqual(err.exception.status_code, status)
        self.assertEqual(glm.inspect(self.task, self.graph).verdict, "待核")

    @patch.object(topo_api, "project", return_value={"revision": 5})
    @patch.object(topo_api, "changes", side_effect=[{"version": 3}, {"version": 4}])
    @patch.object(topo_api, "analyze_core")
    @patch.object(glm, "complete", return_value='{"verdict":"待核","evidence":"见表"}')
    def test_stale_advice_discarded(self, complete, analyze, changes, project):
        analyze.return_value = self.graph
        with self.assertRaises(HTTPException) as err:
            topo_api.inspect_region(topo_api.CORE_KEY, self.task)
        self.assertEqual(err.exception.status_code, 409)
        complete.assert_called_once()
