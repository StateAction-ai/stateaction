# Logo

`logo.svg` is the only file that defines the StateAction mark and its colours.
Every product icon and the web mark are generated from it. Do not edit the
outputs. On dark backgrounds the mark has a transparent background; elsewhere it
sits on its dark tile.

After changing `logo.svg` or the generator, regenerate and commit the result.
This needs ImageMagick (`magick`).

```sh
agent-resource run -- python3 scripts/brand/generate.py
```

`generated.json` records the hashes of the source, the generator and every
output. The `brand:test` target runs in the local gate and fails when any of
them differs, or when an icon directory holds a file the generator does not
produce. `python3 scripts/brand/generate.py --check` shows the differences.

The full list of outputs is in `generated.json`. Test-only icons in
`apps/mobile/tool/source_hash_probe` and `packages/stateaction_recorder/example` are
not generated.
