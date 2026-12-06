# Historical capture diagnostics

The Android collector and processing pipeline use the StateAction capture contracts. Use [the capture contract](../packages/contracts/capture/README.md) and [worker tools](../workers/processing/README.md) for current captures. The SDK-independent [MCAP inspection tool](../scripts/inspect_capture.py) can also inspect the archived ROS 2 recordings. Use a disposable copy of the recording when running it.

The earlier geometry and skeleton experiments used the Stera SDK and its original model and timestamp assumptions. To reproduce them, check out the pinned SDK into an ignored directory and install it in a separate Python 3.11 environment.

```sh
git clone https://github.com/fpv-labs/stera-sdk.git artifacts/legacy-diagnostics/sdk
git -C artifacts/legacy-diagnostics/sdk checkout --detach df6a5ec8919053c5cd448db83d4816e1faaaec62
uv venv --python 3.11 .venv-stera
uv pip install --python .venv-stera/bin/python -r requirements-legacy-diagnostics.txt -e artifacts/legacy-diagnostics/sdk
.venv-stera/bin/python -m unittest discover -s tests/legacy_diagnostics -v
```

Use `STATEACTION_LEGACY_SDK` to point the historical scripts at another checkout of the same revision. The historical capture export commands keep their original model and receipt behavior. Test fixtures and receipts remain under [tests/fixtures](../tests/fixtures) and [docs/validation](validation).

The main CI workflow and the app build use the maintained tooling and run without the SDK checkout. The separate test command above exercises the historical JPEG geometry reader and calibration behavior.
