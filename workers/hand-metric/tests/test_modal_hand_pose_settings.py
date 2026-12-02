"""Offline tests for the Modal H100 entrypoint settings (SA-169, no modal import/deploy)."""

from __future__ import annotations

import ast
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load_settings():
    spec = importlib.util.spec_from_file_location(
        "modal_hand_pose_settings", ROOT / "modal_hand_pose_settings.py"
    )
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class ModalHandPoseSettingsTests(unittest.TestCase):
    def test_function_options_enforce_h100_and_safety_bounds(self) -> None:
        settings = _load_settings()
        opts = settings.function_options({})
        self.assertEqual(opts["gpu"], "H100")
        self.assertEqual(opts["retries"], 0)
        self.assertEqual(opts["max_containers"], 1)
        self.assertEqual(opts["min_containers"], 0)
        self.assertTrue(opts["single_use_containers"])
        self.assertTrue(opts["restrict_modal_access"])
        self.assertEqual(opts["secrets"], [])
        self.assertEqual(opts["cpu"], 8)
        self.assertEqual(opts["memory"], 32768)
        self.assertEqual(opts["timeout"], 7200)

    def test_budget_s_rejects_out_of_range(self) -> None:
        settings = _load_settings()
        self.assertEqual(settings.budget_s({"VIDIHAND2_BUDGET_S": "1800"}), 1800)
        with self.assertRaises(ValueError):
            settings.budget_s({"VIDIHAND2_BUDGET_S": "100"})
        with self.assertRaises(ValueError):
            settings.budget_s({"VIDIHAND2_BUDGET_S": "99999"})

    def test_modal_entrypoint_parses_and_enforces_offline_readonly(self) -> None:
        src = (ROOT / "modal_hand_pose.py").read_text()
        ast.parse(src, filename="modal_hand_pose.py")
        self.assertIn('"HF_HUB_OFFLINE": "1"', src)
        self.assertIn("models.read_only()", src)
        self.assertIn("run_graph_bootstrap", src)


if __name__ == "__main__":
    unittest.main()
