<h1><img src="brand/logo.svg" alt="" width="44" height="44"> StateAction.ai</h1>

**An open-source egocentric data pipeline for robot learning.**

Capture first-person video on Android, process it into timestamped action segments, captions and estimated hand pose, then review the results in your browser.

[Explore the live clip](https://stateaction.ai/) · [Run the pipeline](#quickstart) · [Request a sample for your study](https://stateaction.ai/#collection)

[![Animated clip review showing egocentric video, action segments, captions and estimated 3D hand pose](docs/assets/clip-review.gif)](https://stateaction.ai/)

In the live demo, scrub the clip, select an action segment, and inspect its caption and estimated hand pose.

The GIF is a cropped, sped-up screen recording of StateAction’s review of an [IndEgo clip](https://huggingface.co/datasets/FraunhoferIPK/IndEgo/blob/c822468b5e0c9c42ebbf2939d3be936c2b203704/2_Inspection_Repair/mp4_480/User_15_410_0511_1_480.mp4) by Vivek Chavan, Yasmina Imgrund, Tung Dao, Sanwantri Bai, Bosong Wang, Ze Lu, Oliver Heimann, and Jörg Krüger (2025), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). StateAction adds the captions, segments, and hand-pose overlay.

## What you can do

- **Collect first-person recordings.** Capture on Android and upload to your stack. Processing keeps source frame and timestamp references so you can trace results back to the original recording.
- **Process and review clips.** Run the annotation pipeline, check where actions start and end, read their captions, and inspect estimated hand pose in the web console.
- **Use it in a study.** [Set up the open-source stack](https://stateaction.ai/#stack) or [tell us what you need recorded](https://stateaction.ai/#collection) to request a sample.

## Quickstart

On Linux, install Git, Make, Node 24.22.2, pnpm 10.33.0, uv 0.13.6, Python 3, and Docker with Compose. Then run:

```sh
git clone https://github.com/StateAction-ai/stateaction.git
cd stateaction
make install
make render-cli
uv sync --project workers/controller --locked
make smoke
```

The smoke test checks the web API, PostgreSQL migrations, S3-compatible storage and registration of the processing task in the local Render runner. It uses local services and requires neither a cloud account nor a GPU. The [platform guide](scripts/platform/README.md#real-local-runtime) covers running the stack interactively. See [mobile setup](scripts/mobile/README.md) to build the Android collector.

The project is under active development. See the [delivery scope](docs/delivery-scope.md) for supported workflows and validation limits. Hand pose is an estimate, and the smoke test does not qualify physical sensors or long recordings. The [database guide](packages/server/database.md) walks through a first server query change.

## Repository map

| Path                                                                                              | What lives there                                                      |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [`apps/mobile`](apps/mobile) and [`packages/stateaction_recorder`](packages/stateaction_recorder) | Flutter collector and native recorder plugin                          |
| [`apps/web`](apps/web)                                                                            | Landing page, review console and API                                  |
| [`workers`](workers), [`recipes`](recipes) and [`modules`](modules)                               | Job orchestration, processing workers and replaceable pipeline stages |
| [`packages/contracts`](packages/contracts) and [`packages/server`](packages/server)               | Versioned contracts and server helpers                                |
| [`infra`](infra) and [`scripts`](scripts)                                                         | Local infrastructure, deployment and development tooling              |
| [`docs`](docs)                                                                                    | Architecture, operations and validation                               |

## Contributing and licensing

See [Contributing](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md), and the [security policy](SECURITY.md).

StateAction code is available under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for third-party terms. Obtain the FLORA segmentation and captioning models separately. The versions used by StateAction are covered by NVIDIA’s non-commercial research license.
