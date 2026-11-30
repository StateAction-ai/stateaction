#!/usr/bin/env python3
"""Record seeded takes and replay both orientations on the guarded emulator."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import re
import struct
import subprocess
import time
from pathlib import Path
from xml.etree import ElementTree

from resource_guard import check_emulator, current_lane
from verify_camera2_capture import verify

PACKAGE = "ai.stateaction.collector.sa139sim"
ACTIVITY = PACKAGE + "/ai.stateaction.collector.MainActivity"
REMOTE_DUMP = "/data/local/tmp/stateaction-camera2-ui.xml"
REMOTE_SOURCE = f"/storage/emulated/0/Android/data/{PACKAGE}/files/ar_sessions"


class Emulator:
    def __init__(self, serial: str) -> None:
        if not re.fullmatch(r"emulator-\d+", serial):
            raise ValueError("Select the dedicated Android emulator by serial.")
        self.serial = serial
        if self.adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1":
            raise ValueError("The selected transport is not an Android emulator.")

    def adb(self, *args: str, timeout: float = 20) -> bytes:
        return subprocess.run(
            ["adb", "-s", self.serial, *args],
            stdout=subprocess.PIPE,
            check=True,
            timeout=timeout,
        ).stdout

    def find(self, pattern: str, timeout: float = 40) -> tuple[int, int]:
        end = time.monotonic() + timeout
        seen: list[str] = []
        while time.monotonic() < end:
            try:
                self.adb("shell", "uiautomator", "dump", REMOTE_DUMP, timeout=12)
                document = ElementTree.fromstring(
                    self.adb("exec-out", "cat", REMOTE_DUMP)
                )
            except (subprocess.SubprocessError, ElementTree.ParseError):
                continue
            seen = []
            for node in document.iter("node"):
                label = " ".join(
                    filter(None, (node.get("text"), node.get("content-desc")))
                )
                if label:
                    seen.append(label)
                coordinates = re.findall(r"\d+", node.get("bounds", ""))
                if re.search(pattern, label, re.I) and len(coordinates) == 4:
                    left, top, right, bottom = map(int, coordinates)
                    return (left + right) // 2, (top + bottom) // 2
        raise RuntimeError(f"{pattern} missing. Visible labels {seen}")

    def input_at(self, xy: tuple[int, int]) -> None:
        self.adb("shell", "input", "tap", str(xy[0]), str(xy[1]))

    def tap(self, pattern: str) -> None:
        self.input_at(self.find(pattern))

    def sessions(self) -> set[str]:
        try:
            return set(self.adb("shell", "ls", REMOTE_SOURCE).decode().splitlines())
        except subprocess.CalledProcessError:
            return set()

    def screenshot(self, path: Path) -> None:
        path.write_bytes(self.adb("exec-out", "screencap", "-p"))

    def rotate(self, rotation: int) -> None:
        self.adb("shell", "wm", "user-rotation", "lock", str(rotation))
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            window = self.adb("shell", "dumpsys", "window", "displays").decode()
            if re.search(
                rf"mRotation=(?:(?:ROTATION_)?{rotation * 90}|{rotation})\b", window
            ):
                return
            time.sleep(0.2)
        raise RuntimeError(f"Emulator did not rotate to {rotation}")

    def replay(self, frames: int, destination: Path) -> dict:
        self.tap(rf"\b{frames} frames\b")
        self.tap("/camera/rgb/video")
        self.find("^Play$")
        remote = (
            self.adb(
                "shell",
                "run-as",
                PACKAGE,
                "--user",
                "0",
                "find",
                "cache/recording-playback",
                "-name",
                "playback.mp4",
            )
            .decode()
            .splitlines()
        )
        if len(remote) != 1:
            raise ValueError("Expected one cached local playback file.")
        path = destination / "playback.mp4"
        path.write_bytes(
            self.adb("exec-out", "run-as", PACKAGE, "--user", "0", "cat", remote[0])
        )
        media = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "v:0",
                    "-show_streams",
                    "-of",
                    "json",
                    str(path),
                ]
            )
        )
        subprocess.run(
            ["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"],
            check=True,
            timeout=40,
        )
        self.tap("^Play$")
        self.screenshot(destination / "playback.png")
        return media["streams"][0]


def compare_preview(preview: Path, video: Path) -> dict[str, float]:
    """Compare a VirtualScene preview with the first displayed MP4 frame."""

    def pixels(path: Path, crop: str = "") -> bytes:
        filters = crop + "scale=160:120,format=gray,crop=100:65:30:27"
        return subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(path),
                "-vf",
                filters,
                "-frames:v",
                "1",
                "-f",
                "rawvideo",
                "-",
            ],
            timeout=25,
        )

    with preview.open("rb") as screenshot:
        header = screenshot.read(24)
    if (
        header[:8] != b"\x89PNG\r\n\x1a\n"
        or len(header) != 24
        or struct.unpack(">II", header[16:24]) != (1280, 720)
    ):
        raise ValueError(
            "Orientation comparison requires a 1280 × 720 VirtualScene screenshot."
        )
    a = pixels(preview, "crop=864:648:208:36,")
    b = pixels(video)
    upside_down = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(video),
            "-vf",
            "hflip,vflip,scale=160:120,format=gray,crop=100:65:30:27",
            "-frames:v",
            "1",
            "-f",
            "rawvideo",
            "-",
        ],
        timeout=25,
    )
    if len(a) != 6500 or len(b) != len(a) or len(upside_down) != len(b):
        raise ValueError(
            "The preview and MP4 do not have comparable VirtualScene frames."
        )

    def correlation(pixels: bytes) -> float:
        center_a = sum(a) / len(a)
        center_b = sum(pixels) / len(pixels)
        x = [pixel - center_a for pixel in a]
        y = [pixel - center_b for pixel in pixels]
        numerator = sum(u * v for u, v in zip(x, y, strict=True))
        return numerator / math.sqrt(sum(u * u for u in x) * sum(v * v for v in y))

    match, reversed_image = correlation(b), correlation(upside_down)
    if match < 0.94 or reversed_image > 0.7:
        raise ValueError(
            f"Preview and displayed MP4 disagree ({match:.3f}, reverse {reversed_image:.3f})."
        )
    return {"match": match, "reverse": reversed_image}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--runs", type=int, default=20)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if args.runs < 2:
        parser.error("The loop must exercise both landscape orientations.")
    if current_lane() != "emulator" or len(check_emulator()) != 1:
        parser.error("Run under the emulator lane with the guarded emulator running.")
    args.output.mkdir(parents=True, exist_ok=True)
    device = Emulator(args.serial)
    device.adb("install", "--user", "0", "-r", str(args.apk), timeout=90)
    device.adb(
        "shell", "pm", "grant", "--user", "0", PACKAGE, "android.permission.CAMERA"
    )
    device.adb("shell", "am", "force-stop", "--user", "0", PACKAGE)
    device.adb("shell", "am", "start", "-W", "--user", "0", "-n", ACTIVITY)
    home_control = "Export device capability report"
    device.find(home_control)
    result_file = args.output / "collector-stop-stress.json"
    receipt = {
        "apk_sha256": hashlib.sha256(args.apk.read_bytes()).hexdigest(),
        "serial": args.serial,
        "runs": [],
    }
    randomizer = random.Random(139)
    try:
        for index in range(args.runs):
            before = device.sessions()
            device.tap("^Open camera$")
            rotation = 1 if index % 2 == 0 else 3
            device.rotate(rotation)
            start = device.find("^Record$")
            checked = index < 2 or index % 3 == 0
            if checked:
                device.tap("^Check mount$")
                start = device.find("^Record anyway$")
            if index < 2:
                time.sleep(2.0)
                device.screenshot(args.output / f"framing-rotation-{rotation}.png")
            device.input_at(start)
            stop = device.find("Stop & Save")
            if index < 2:
                device.screenshot(args.output / f"recording-rotation-{rotation}.png")
            delay = 5 if index < 2 else randomizer.uniform(0.02, 4)
            time.sleep(delay)
            device.input_at(stop)
            device.find(home_control, 55)
            new_sessions = device.sessions() - before
            if len(new_sessions) != 1:
                raise RuntimeError(f"Expected one take. Found {new_sessions}.")
            take = new_sessions.pop()
            device.adb("pull", f"{REMOTE_SOURCE}/{take}", str(args.output), timeout=60)
            result = verify(args.output / take, simulation=True)
            if (result["mount_check"]["status"] == "skip") == checked:
                raise ValueError(
                    "Mount check override does not agree with the action taken."
                )
            if index < 2 and result["mount_check"]["samples"] == 0:
                raise ValueError(
                    "The live detector produced no samples in the mount check."
                )
            expected_rotation = 90 - rotation * 90
            if result["rotation"] != expected_rotation % 360:
                raise ValueError(
                    f"Saved rotation does not match display rotation {rotation}."
                )
            if index < 2:
                result["mp4"] = device.replay(result["frames"], args.output / take)
                degrees = [
                    entry["rotation"] % 360
                    for entry in result["mp4"].get("side_data_list", [])
                    if "rotation" in entry
                ]
                if (degrees or [0]) != [result["rotation"]]:
                    raise ValueError(
                        "Playback orientation does not match the recording."
                    )
                result["orientation_match"] = compare_preview(
                    args.output / f"recording-rotation-{rotation}.png",
                    args.output / take / "playback.mp4",
                )
                for _ in range(3):
                    device.adb("shell", "input", "keyevent", "4")
                    try:
                        device.find(home_control, 3)
                        break
                    except RuntimeError:
                        continue
                else:
                    raise RuntimeError(
                        "Could not return to the capture list after replay."
                    )
            receipt["runs"].append(
                {
                    "take": take,
                    "display_rotation": rotation,
                    "stop_delay_s": delay,
                    **result,
                }
            )
            result_file.write_text(json.dumps(receipt, indent=2) + "\n")
            print(
                f"{index + 1}/{args.runs} {take} rotation={rotation} frames={result['frames']}",
                flush=True,
            )
    finally:
        device.adb("shell", "wm", "user-rotation", "free")


if __name__ == "__main__":
    main()
