#!/usr/bin/env python3
"""Generate every product icon from brand/logo.svg.

Without arguments: rewrite all outputs and brand/generated.json (needs ImageMagick).
With --check: verify, using hashes only, that nothing changed since the last run.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "brand/logo.svg"
GENERATOR = "scripts/brand/generate.py"
MANIFEST = "brand/generated.json"

RES = "apps/mobile/android/app/src/main/res"
IOS = "apps/mobile/ios/Runner/Assets.xcassets"
IN_APP = "apps/mobile/assets/icon"
FLUTTER_WEB = "apps/mobile/web"
WEB = "apps/web/app"
WEB_MARK = "apps/web/components/logo.generated.ts"

# Every directory that holds product icons. A new file here that the generator
# does not produce fails --check, so no stale icon can stay behind.
ICON_GLOBS = (
    f"{RES}/mipmap-*dpi/*.png",
    f"{RES}/*.png",
    f"{IOS}/AppIcon.appiconset/*.png",
    f"{IOS}/LaunchLogo.imageset/*.png",
    f"{IOS}/LaunchImage.imageset/*.png",
    f"{IN_APP}/logo_*",
    f"{FLUTTER_WEB}/*.png",
    f"{FLUTTER_WEB}/icons/*",
    f"{WEB}/icon*",
    f"{WEB}/apple-icon*",
    f"{WEB}/favicon*",
)

ANDROID_DENSITIES = {
    "mdpi": 1.0,
    "hdpi": 1.5,
    "xhdpi": 2.0,
    "xxhdpi": 3.0,
    "xxxhdpi": 4.0,
}
IOS_ICONS = {
    "AppIcon-20~ipad": 20,
    "AppIcon-20@2x": 40,
    "AppIcon-20@2x~ipad": 40,
    "AppIcon-20@3x": 60,
    "AppIcon-29": 29,
    "AppIcon-29~ipad": 29,
    "AppIcon-29@2x": 58,
    "AppIcon-29@2x~ipad": 58,
    "AppIcon-29@3x": 87,
    "AppIcon-40~ipad": 40,
    "AppIcon-40@2x": 80,
    "AppIcon-40@2x~ipad": 80,
    "AppIcon-40@3x": 120,
    "AppIcon~ipad": 76,
    "AppIcon@2x": 120,
    "AppIcon@2x~ipad": 152,
    "AppIcon@3x": 180,
    "AppIcon-60@2x~car": 120,
    "AppIcon-60@3x~car": 180,
    "AppIcon-83.5@2x~ipad": 167,
    "AppIcon~ios-marketing": 1024,
}
CANVAS = 1024

SVG = "{http://www.w3.org/2000/svg}"

Circle = tuple[float, float, float, bool]


def load_source(
    path: Path,
) -> tuple[dict[str, str], str, dict[str, str], dict[str, list[Circle]]]:
    root = ET.parse(path).getroot()
    colors = {
        key[len("data-") :]: value
        for key, value in root.attrib.items()
        if key.startswith("data-")
    }
    marks = {
        group.attrib["id"]: [
            (
                float(c.attrib["cx"]),
                float(c.attrib["cy"]),
                float(c.attrib["r"]),
                c.get("class") == "action",
            )
            for c in group
        ]
        for group in root.findall(f"{SVG}g")
    }
    tile = root.find(f"{SVG}rect")
    return (
        colors,
        root.attrib["viewBox"],
        {key: tile.attrib[key] for key in ("x", "y", "width", "rx")},
        marks,
    )


def placed(mark: list[Circle], ink: str, accent: str, width: float) -> str:
    """The mark centred on the canvas, its bounding box `width` units wide."""
    left = min(x - r for x, _, r, _ in mark)
    right = max(x + r for x, _, r, _ in mark)
    top = min(y - r for _, y, r, _ in mark)
    bottom = max(y + r for _, y, r, _ in mark)
    scale = width / (right - left)
    tx = CANVAS / 2 - scale * (left + right) / 2
    ty = CANVAS / 2 - scale * (top + bottom) / 2
    dots = "".join(
        f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" fill="{accent if action else ink}"/>'
        for x, y, r, action in mark
    )
    return f'<g transform="translate({tx:.3f} {ty:.3f}) scale({scale:.5f})">{dots}</g>'


def bare_view_box(mark: list[Circle]) -> str:
    """A square just around the dots, for the mark without its tile."""
    left = min(x - r for x, _, r, _ in mark)
    right = max(x + r for x, _, r, _ in mark)
    top = min(y - r for _, y, r, _ in mark)
    bottom = max(y + r for _, y, r, _ in mark)
    side = max(right - left, bottom - top) * 1.04
    return f"{(left + right - side) / 2:.2f} {(top + bottom - side) / 2:.2f} {side:.2f} {side:.2f}"


def svg_document(body: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CANVAS} {CANVAS}">\n  {body}\n</svg>\n'


def web_module(
    view_box: str, tile: dict[str, str], colors: dict[str, str], mark: list[Circle]
) -> str:
    dots = "".join(
        f"    {{ cx: {x:g}, cy: {y:g}, r: {r:g}, action: {str(action).lower()} }},\n"
        for x, y, r, action in mark
    )
    return (
        f"// Generated from {SOURCE} by {GENERATOR}. Do not edit.\n"
        "export const LOGO = {\n"
        f'  viewBox: "{view_box}",\n'
        f'  bareViewBox: "{bare_view_box(mark)}",\n'
        f"  tile: {{ x: {tile['x']}, y: {tile['y']}, size: {tile['width']}, rx: {tile['rx']} }},\n"
        f'  tileColor: "{colors["tile"]}",\n'
        f'  dotColor: "{colors["dot"]}",\n'
        f'  accentColor: "{colors["accent"]}",\n'
        "  dots: [\n"
        f"{dots}"
        "  ],\n"
        "} as const;\n"
    )


def generate(root: Path) -> list[str]:
    colors, view_box, tile, marks = load_source(root / SOURCE)
    mark = marks["mark"]
    background, dot, accent = colors["tile"], colors["dot"], colors["accent"]
    written: list[str] = []

    def text(relative: str, content: str) -> None:
        (root / relative).write_text(content)
        written.append(relative)

    with tempfile.TemporaryDirectory() as scratch:

        def png(relative: str, size: int, body: str, *, opaque: bool = False) -> None:
            source = Path(scratch) / "icon.svg"
            source.write_text(
                svg_document(body).replace(
                    "<svg ", f'<svg width="{CANVAS}" height="{CANVAS}" '
                )
            )
            command = [
                "magick",
                "-background",
                "none",
                str(source),
                "-resize",
                f"{size}x{size}",
            ]
            if opaque:  # iOS rejects an alpha channel on app icons.
                command += [
                    "-background",
                    background,
                    "-alpha",
                    "remove",
                    "-alpha",
                    "off",
                ]
            command += [
                "-strip",
                "-define",
                "png:exclude-chunk=date,time",
                str(root / relative),
            ]
            subprocess.run(command, check=True)
            written.append(relative)

        square = f'<rect width="{CANVAS}" height="{CANVAS}" fill="{background}"/>'
        circle = f'<circle cx="512" cy="512" r="470" fill="{background}"/>'
        rounded = f'<rect width="{CANVAS}" height="{CANVAS}" rx="{CANVAS * float(tile["rx"]) / float(tile["width"]):.1f}" fill="{background}"/>'
        large = placed(mark, dot, accent, 720)

        for density, factor in ANDROID_DENSITIES.items():
            folder = f"{RES}/mipmap-{density}"
            # Adaptive icon: 108dp canvas; every dot stays inside the 66dp safe circle.
            layer = round(108 * factor)
            png(f"{folder}/ic_launcher_background.png", layer, square)
            png(
                f"{folder}/ic_launcher_foreground.png",
                layer,
                placed(mark, dot, accent, 460),
            )
            png(
                f"{folder}/ic_launcher_monochrome.png",
                layer,
                placed(mark, "#ffffff", "#ffffff", 460),
            )
            png(
                f"{folder}/ic_launcher.png",
                round(48 * factor),
                circle + placed(mark, dot, accent, 640),
            )
        png(f"{RES}/play_store_512.png", 512, square + placed(mark, dot, accent, 700))

        for name, size in IOS_ICONS.items():
            png(
                f"{IOS}/AppIcon.appiconset/{name}.png",
                size,
                square + placed(mark, dot, accent, 720),
                opaque=True,
            )

        # The app picks by theme: tile on light, transparent background on dark.
        for folder in (IN_APP, f"{IOS}/LaunchLogo.imageset"):
            png(f"{folder}/logo_light.png", 120, rounded + large)
            png(f"{folder}/logo_dark.png", 120, large)
        for suffix, size in (("", 200), ("@2x", 400), ("@3x", 600)):
            png(
                f"{IOS}/LaunchImage.imageset/LaunchImage{suffix}.png",
                size,
                rounded + large,
            )

        png(f"{FLUTTER_WEB}/favicon.png", 16, rounded + placed(mark, dot, accent, 780))
        for size in (192, 512):
            png(f"{FLUTTER_WEB}/icons/Icon-{size}.png", size, rounded + large)
            # Maskable icons are cropped to a circle of 80% of the width.
            png(
                f"{FLUTTER_WEB}/icons/Icon-maskable-{size}.png",
                size,
                square + placed(mark, dot, accent, 620),
            )

        png(f"{WEB}/apple-icon.png", 180, square + large, opaque=True)

    text(
        f"{WEB}/icon.svg",
        svg_document(rounded + "\n  " + placed(mark, dot, accent, 780)),
    )
    text(WEB_MARK, web_module(view_box, tile, colors, mark))
    return sorted(written)


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest(root: Path, outputs: list[str]) -> dict:
    return {
        "inputs": {name: digest(root / name) for name in (SOURCE, GENERATOR)},
        "outputs": {name: digest(root / name) for name in outputs},
    }


def check(root: Path) -> list[str]:
    """Every difference between the tree and the recorded generation."""
    recorded = json.loads((root / MANIFEST).read_text())
    problems = []
    for name, expected in {**recorded["inputs"], **recorded["outputs"]}.items():
        path = root / name
        if not path.is_file():
            problems.append(f"missing: {name}")
        elif digest(path) != expected:
            problems.append(f"changed: {name}")
    present = {
        str(path.relative_to(root))
        for pattern in ICON_GLOBS
        for path in root.glob(pattern)
        if path.is_file()
    }
    problems += [
        f"not generated: {name}" for name in sorted(present - set(recorded["outputs"]))
    ]
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    if parser.parse_args().check:
        problems = check(ROOT)
        for problem in problems:
            print(problem)
        if problems:
            print(f"Logo outputs are stale. Run: python3 {GENERATOR}")
        return 1 if problems else 0
    outputs = generate(ROOT)
    (ROOT / MANIFEST).write_text(json.dumps(manifest(ROOT, outputs), indent=2) + "\n")
    print(f"Generated {len(outputs)} files from {SOURCE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
