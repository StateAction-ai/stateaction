"""Pinned identities for the ViDiHand2 metric hand pose model (SA-167). Not yet used to gate
anything in the CPU-only code path this ticket covers; the real GPU adapter (a follow-up) will
read these to verify the published checkpoint and MANO weights before any run.
"""

VIDIHAND2_REPO = "https://github.com/NTUYWANG103/ViDiHand"
VIDIHAND2_REV = "23cf80c"
VIDIHAND2_WEIGHTS_REPO = "WANG-XIXI/ViDiHand"
VIDIHAND2_WEIGHTS_REV = "5117c7a34939cd6a2af0da12859237a38ede4276"
VDM_SHA256 = "8767174a11122c669912c523bc2245d285065b83cc7cc7d88478515f7c788e3b"
PROJECTOR_SHA256 = "535c0f93b3f3c5b341f77537e7557c8763aee7e7bc0ec8ad7728a32f094ec534"
# The official MPI mano_v1_2.zip file, never the third-party HF repackage.
MANO_RIGHT_SHA256 = "45d60aa3b27ef9107a7afd4e00808f307fd91111e1cfa35afd5c4a62de264767"

# Optional Tier-3 camera intrinsics estimator (SA-168): Depth Anything 3 (DA3-GIANT-1.1),
# used only when a clip has no in-MCAP or metadata calibration AND --allow-da3-fallback is set.
# Always loaded offline after sha256 verification (never auto-downloaded at run time).
DA3_REPO = "depth-anything/DA3-GIANT-1.1"
DA3_WEIGHTS_FILENAME = "model.safetensors"

# ViDiHandV2's own class docstring (vidihand_v2/inference.py): "joints3d [T, 2, 21, 3] (metres,
# camera frame, hands [left, right], MANO joint order then the five fingertips)" — `predict()`
# returns this same order unchanged (no OpenPose reindex happens after `solve()`). The exact
# per-index names below are derived from `utils/mano.py`'s `ManoModel.parents` (joints 16-20's
# parent is each finger's distal joint: 16->15 thumb, 17->3 index, 18->6 middle, 19->12 ring,
# 20->9 pinky) and its `FINGERS`/comment ("wrist, index, middle, pinky, ring, thumb, then the
# thumb, index, middle, ring and pinky tips"). Named here (plan criterion 3: "in one named
# joint order") rather than reordered, since reordering would be one more place to get wrong
# for no benefit over just recording the real order.
JOINT_ORDER_NAME = "mano_v1_wrist_fingers_then_5_fingertips"
JOINT_ORDER = (
    "wrist",
    "index_mcp",
    "index_pip",
    "index_dip",
    "middle_mcp",
    "middle_pip",
    "middle_dip",
    "pinky_mcp",
    "pinky_pip",
    "pinky_dip",
    "ring_mcp",
    "ring_pip",
    "ring_dip",
    "thumb_cmc",
    "thumb_mcp",
    "thumb_ip",
    "thumb_tip",
    "index_tip",
    "middle_tip",
    "ring_tip",
    "pinky_tip",
)
