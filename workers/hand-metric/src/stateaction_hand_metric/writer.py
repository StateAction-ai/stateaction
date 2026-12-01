"""Atomic `.npz` + `.json` output writer (SA-167). Copies the tmp-then-`Path.replace()` idiom
from `workers/flora/flora_ext/manifest.py`'s `write_manifest` exactly, for both files."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

NPZ_NAME = "hand-metric.npz"
JSON_NAME = "hand-metric.json"


def write_output(
    out_dir: Path, *, arrays: dict[str, Any], provenance: dict[str, Any]
) -> tuple[Path, Path]:
    """Writes `out_dir/hand-metric.npz` (plain `np.savez`, not compressed — this is bounded,
    short-lived per-segment output, not a long-term archive, so the simpler/faster uncompressed
    format is picked) and `out_dir/hand-metric.json` (`json.dumps(provenance, indent=1,
    sort_keys=True) + "\\n"`), BOTH atomically via the tmp-then-`Path.replace()` idiom from
    `flora_ext/manifest.py`'s `write_manifest`. Returns `(npz_path, json_path)`.

    If either write fails partway, no `.tmp` file is ever left in place of the real target —
    `Path.replace()` already guarantees that for the file it is called on; this function simply
    never skips the tmp step for either file.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    npz_path = out_dir / NPZ_NAME
    json_path = out_dir / JSON_NAME

    npz_tmp = out_dir / (NPZ_NAME + ".tmp")
    with npz_tmp.open("wb") as f:
        # np.savez on a string path would auto-append ".npz" to a name already ending in
        # ".tmp" (giving "hand-metric.npz.tmp.npz"); writing to an open file object avoids that.
        np.savez(f, **arrays)
    npz_tmp.replace(npz_path)

    json_tmp = out_dir / (JSON_NAME + ".tmp")
    json_tmp.write_text(json.dumps(provenance, indent=1, sort_keys=True) + "\n")
    json_tmp.replace(json_path)

    return npz_path, json_path
