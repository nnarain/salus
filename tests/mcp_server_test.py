import ast
import unittest
from pathlib import Path
from typing import Any, Literal
from unittest.mock import AsyncMock


class BiometricToolsTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tree = ast.parse((Path(__file__).resolve().parents[1] / "mcp/server.py").read_text())
        names = {"saved_data", "post", "add_biometric", "edit_entry", "get_scale_settings", "fetch", "parse_date"}
        nodes = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in names]
        for node in nodes:
            node.decorator_list = []
        from datetime import date

        self.request = AsyncMock()
        self.tools = {"Any": Any, "Literal": Literal, "date": date, "request": self.request}
        exec(compile(ast.Module(body=nodes, type_ignores=[]), "mcp/server.py", "exec"), self.tools)

    async def test_add_passes_only_level_and_preserves_adjustment(self):
        adjustment = {"original_value": 16, "stored_value": 15, "reason": "Capped to the device range"}
        self.request.return_value = {"data": [{"value": 15, "scale_min": 0, "scale_max": 15}], "adjustment": adjustment}
        result = await self.tools["add_biometric"]("2026-12-31", "visceral_fat_level", 16, "level")
        self.request.assert_awaited_once_with("POST", "biometrics", {
            "date": "2026-12-31", "metric_type": "visceral_fat_level", "value": 16, "unit": "level", "notes": None,
        })
        self.assertEqual(result["value"], 15)
        self.assertEqual(result["adjustment"], adjustment)
        with self.assertRaises(TypeError):
            await self.tools["add_biometric"]("2026-12-31", "visceral_fat_level", 16, "level", scale_max=99)

    async def test_edit_preserves_capping_notice_and_settings_are_read_only(self):
        adjustment = {"original_value": 16, "stored_value": 15}
        self.request.return_value = {"data": {"id": "entry", "value": 15}, "adjustment": adjustment}
        result = await self.tools["edit_entry"]("biometrics", "entry", {"value": 16})
        self.assertEqual(result["adjustment"], adjustment)
        self.request.assert_awaited_with("PATCH", "biometrics/entry", {"value": 16})
        self.request.return_value = {"data": {"scale_min": 0, "scale_max": 15}}
        self.assertEqual(await self.tools["get_scale_settings"](), {"scale_min": 0, "scale_max": 15})
        self.request.assert_awaited_with("GET", "scale-settings")

    async def test_uncapped_saves_keep_existing_result_shape(self):
        self.request.return_value = {"data": [{"value": 8}]}
        self.assertEqual(await self.tools["add_biometric"]("2026-12-31", "visceral_fat_level", 8, "level"), {"value": 8})


if __name__ == "__main__":
    unittest.main()
