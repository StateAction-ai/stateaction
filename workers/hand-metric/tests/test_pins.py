"""Sanity checks on the pinned identities (SA-167) — not re-verifying the hashes themselves
(those are checked against real files in test_checkpoint.py / the manual real-adapter smoke
test), just the shape of the constants other modules rely on.
"""

import re
import unittest

from stateaction_hand_metric import pins

HEX64 = re.compile(r"^[0-9a-f]{64}$")


class PinsShapeTests(unittest.TestCase):
    def test_every_sha256_constant_is_64_lowercase_hex_chars(self) -> None:
        for name in ("VDM_SHA256", "PROJECTOR_SHA256", "MANO_RIGHT_SHA256"):
            value = getattr(pins, name)
            self.assertTrue(
                HEX64.match(value), f"{name} is not 64 lowercase hex chars: {value!r}"
            )

    def test_joint_order_has_21_unique_names(self) -> None:
        self.assertEqual(len(pins.JOINT_ORDER), 21)
        self.assertEqual(len(set(pins.JOINT_ORDER)), 21)

    def test_joint_order_starts_with_wrist_and_ends_with_the_five_tips(self) -> None:
        self.assertEqual(pins.JOINT_ORDER[0], "wrist")
        self.assertEqual(
            pins.JOINT_ORDER[16:],
            ("thumb_tip", "index_tip", "middle_tip", "ring_tip", "pinky_tip"),
        )


if __name__ == "__main__":
    unittest.main()
