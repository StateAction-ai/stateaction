"""The committed icons match brand/logo.svg and the check notices drift."""

import itertools
import json
import math
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import generate  # noqa: E402


class CommittedOutputs(unittest.TestCase):
    def test_outputs_match_the_source(self):
        self.assertEqual(generate.check(generate.ROOT), [])

    def test_web_mark_follows_the_source(self):
        colors, view_box, tile, marks = generate.load_source(
            generate.ROOT / generate.SOURCE
        )
        self.assertEqual(
            (generate.ROOT / generate.WEB_MARK).read_text(),
            generate.web_module(view_box, tile, colors, marks["mark"]),
        )

    def test_web_icon_follows_the_source(self):
        colors, _, _, marks = generate.load_source(generate.ROOT / generate.SOURCE)
        icon = (generate.ROOT / generate.WEB / "icon.svg").read_text()
        self.assertIn(
            generate.placed(marks["mark"], colors["dot"], colors["accent"], 780), icon
        )

    def test_source_preview_matches_the_colours_and_tile(self):
        root = generate.ET.parse(generate.ROOT / generate.SOURCE).getroot()
        colors, view_box, tile, _ = generate.load_source(
            generate.ROOT / generate.SOURCE
        )
        rect = root.find(f"{generate.SVG}rect")
        self.assertEqual(rect.get("fill"), colors["tile"])
        self.assertEqual(rect.get("height"), tile["width"])
        self.assertEqual(
            view_box, f"{tile['x']} {rect.get('y')} {tile['width']} {tile['width']}"
        )
        for group in root.findall(f"{generate.SVG}g"):
            self.assertEqual(group.get("fill"), colors["dot"])
            for circle in group:
                action = circle.get("class") == "action"
                self.assertEqual(
                    circle.get("fill"), colors["accent"] if action else None
                )

    def test_dots_never_overlap(self):
        _, _, _, marks = generate.load_source(generate.ROOT / generate.SOURCE)
        for first, second in itertools.combinations(marks["mark"], 2):
            gap = math.dist(first[:2], second[:2]) - first[2] - second[2]
            self.assertGreater(gap, 2, (first, second))

    def test_source_has_one_action_dot(self):
        _, _, _, marks = generate.load_source(generate.ROOT / generate.SOURCE)
        self.assertEqual(list(marks), ["mark"])
        for mark in marks.values():
            self.assertEqual(sum(action for *_, action in mark), 1)


class Drift(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        recorded = json.loads((generate.ROOT / generate.MANIFEST).read_text())
        for name in [generate.MANIFEST, *recorded["inputs"], *recorded["outputs"]]:
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(generate.ROOT / name, self.root / name)
        self.assertEqual(generate.check(self.root), [])

    def append(self, name):
        with (self.root / name).open("ab") as handle:
            handle.write(b"\n")

    def test_changed_source_generator_or_output_fails(self):
        for name in (
            generate.SOURCE,
            generate.GENERATOR,
            f"{generate.RES}/mipmap-mdpi/ic_launcher.png",
        ):
            with self.subTest(name=name):
                original = (self.root / name).read_bytes()
                self.append(name)
                self.assertEqual(generate.check(self.root), [f"changed: {name}"])
                (self.root / name).write_bytes(original)

    def test_missing_output_fails(self):
        name = f"{generate.WEB}/apple-icon.png"
        (self.root / name).unlink()
        self.assertEqual(generate.check(self.root), [f"missing: {name}"])

    def test_icon_the_generator_does_not_produce_fails(self):
        name = f"{generate.IOS}/AppIcon.appiconset/Old.png"
        (self.root / name).write_bytes(b"old")
        self.assertEqual(generate.check(self.root), [f"not generated: {name}"])


if __name__ == "__main__":
    unittest.main()
