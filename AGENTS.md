# StateAction.ai agent instructions

Android capture/upload, backend processing and web review of robot recordings for researchers.
Private repo `StateAction-ai/stateaction`. Nx monorepo: pnpm (TypeScript), uv (Python), Flutter/pub/Gradle (mobile).
Read the linked doc before working in its area.

## Current scope ([full text](docs/delivery-scope.md))

- A recording of up to about two hours yields action segments, a caption per segment and hand pose, reviewed in the web UI (Rerun for hand pose).
- Keep it simple. Camera-frame metric hand pose (unvalidated until certified) and optional MANO hand mesh visualization for review are allowed behind a replaceable interface alongside MediaPipe; depth processing and iOS stay deferred.
- Segmentation and captioning start with NVIDIA FLORA (non-commercial licence, proof only). Keep it behind a replaceable interface.
- Record model name, revision, weights hash, prompt, decoding parameters and GPU type with every segment and caption.
- The clip is the pipeline and review unit ([design](docs/components/clip-pipeline.md)). Clips are cut only inside detected non-action spans, never inside an action; a short or all-action recording is one clip. Keep the raw source whole, keep source frame IDs and timestamps in every clip output, and record every excluded span with reason, signals, thresholds and filter version. A failed filter is "not filtered" (one whole-recording clip), never a silent skip. Cutting stays off until a certified filter configuration (implementation, parameter digest, signal set) shows at least 99% manipulation recall on labelled recordings. Use a downscaled proxy only after it is shown equivalent.
- Preserve raw source and frame/timestamp identity. Keep truthful no-hand/failed results: store failed model windows and captions as failed, never empty.
- Never fabricate detections or silently weaken thresholds.
- Stay deployable on Render. Create no paid resource (GPU compute, model downloads to paid storage) without authorization and a recorded spend cap.

## Contract changes

- Before the v1 release, keep one active, unsuffixed Protobuf definition per StateAction-owned contract family. Edit that definition in place and generate bindings from it. Keep MCAP, its third-party message schemas, and raw recording bytes in their existing formats.
- Update the active `packages/contracts/api/catalog.json` in place. Keep published numbered catalogs for historical reads.
- Update producers, readers, and shared fixtures together. Run the cross-language codec, validation, and compatibility checks. Preserve field numbers and meanings. Reserve both the names and numbers of removed fields.
- During a transport cutover, account for independently deployed clients, queued jobs, and retained recordings before removing the old reader. Normalize only at the compatibility boundary. Preserve existing retry semantics by hashing normalized request values, and verify stored artifacts against their exact bytes.
- After v1, evolve public contracts compatibly. Give an incompatible public change its own release boundary and a documented transition. Keep historical data readable with the schema that wrote it or a verified import path.

## Commands

- Setup: `pnpm install --frozen-lockfile` and the documented uv sync. Hook and gate details: see [local-ci.md](docs/local-ci.md).
- Check: `pnpm check`. Affected only: `pnpm affected --base=<base> --head=<head>`.
- Full gate: `pnpm ci:local`. Receipt: `pnpm ci:verify`. Land (rebase, gate, merge in one ticket): `pnpm ci:land --pr <n>`; manual merge: `pnpm ci:merge --pr <n> --execute`.
- Every local command goes through `agent-resource run [--lane ci|android-build|emulator] -- <command>`. Edits, git, lint, typecheck, targeted tests, servers and reviews are Free (no `--lane`): no slot, no wait, a capped scope each (`--mem` lowers it).
- Gates, Flutter/Gradle builds and emulator sessions take their lane: `ci` and `android-build` one ticket per repository, `emulator` one machine-wide. FIFO via the pinned `agentqueue`; a ticket outlives a killed agent and Ctrl-C only detaches. Lanes never nest; work inside a ticket runs under it. Other projects' roots are never queued. Details: [workstation-resource-guard.md](docs/components/workstation-resource-guard.md).
- Emulator: `bash scripts/supervise_capture_emulator.sh` in a persistent terminal, not under `agent-resource run`.
- Verify the warm emulator: `agent-resource run -- bash scripts/start_capture_emulator.sh --ar --verify-only`.
- Physical phone: `python3 scripts/android_personal_device.py --serial S --user <verified personal id> ...`.

## Hard safety rules

- NEVER install, update, launch or test any app, APK, test package or spike in the user's company/work profile. Permission to use the phone does not override this.
- Never reinstall `ai.stateaction.spike.capture` in the work profile.
- Before any physical-device mutation run `adb -s "$ANDROID_SERIAL" shell cmd user list -v` and verify the personal full user (user 0, work user 10 on 2026-10-31; recheck every session).
- Every install, launch, grant, force-stop, data clear and uninstall passes that explicit `--user`. Never unscoped, never `--user all`.
- Never alter work-profile policy or enumerate company accounts/apps. If targeting is ambiguous, stop and report.
- Exactly one Android emulator across all projects, AVDs, ports and agents. Use the guarded launcher only.
- Never run `emulator.agent-vendor` directly, bypass the machine-wide lock, reset the AVD, update the global SDK, replace the pinned emulator or run `xhost +`.
- If the `agent-resource` guard is missing or refuses admission, stop. No unbounded retry.
- Zero swap, 6 GiB per lane or Free job, 1 GiB per service (storage 2 GiB, PostgreSQL 2.5 GiB by measurement), host RAM under 80% (the aggregate cap is dynamic and at most 24 GiB; numbers in the guard doc). Lane jobs need the 20% reserve plus 8 GiB available; the watchdog stops our workloads below the reserve. Never nest lanes or add ad hoc lock files.
- There is no one-heavy-job rule. Several full gates and other heavy jobs run at the same time while the memory budget allows (two 6 GiB lane jobs at the 24 GiB cap); admission is by memory only, and the lane jobs the budget cannot hold wait in FIFO order (a heavy job outside the lane queue is refused instead). Two `android-build` tickets never run in the same worktree. The emulator stays the single exception: exactly one machine-wide.
- Gradle: pinned JDK21, heap at most 2 GiB, two workers, no persistent daemons. Clean leftover processes after tests.
- Emulator rendering is KVM plus host GPU. Software rendering is never a silent default. Label it `software-rendering-not-accelerated`; never cite it as accelerated evidence.
- Emulator results are never physical-device qualification.
- Before handing a build to the user, run simulations and local end-to-end tests, including the changed camera/encoder/recording path where the simulator supports it.
- Ask for physical testing only for a named hardware-only limit. Physical capture needs an intentional user Start.
- Raw recordings, captured images, credentials and raw worker payloads stay out of Git and out of caches. Never print or persist credentials.
- Never push to, force-push or rewrite `main` or merged history, or touch another worker's branch.
- Never use `--no-verify` or an admin merge. Never merge without a valid local receipt.
- Pin repository mutations to the `timothywangdev` GitHub account. Do not change billing or account privileges.
- Cache only deterministic builds and isolated checks. Uploads, DB/workflow integration, device simulations and provider mutations run uncached. A per-run or per-worker database cloned from a verified, content-keyed, sealed template is a fresh fixture (user-approved 2026-11-22).

## Workflow

- One ticket, one PR, one primary Linear ticket. Search all PRs (including closed/merged) first and update the original. Never create a ticket without the user's say-so.
- A ticket is open or closed. Every PR body and commit has exactly one `Fixes SA-n`, never `Refs`. Merge only when EVERY acceptance criterion is demonstrated on the final head (checklist in the PR body); an unmet criterion blocks the merge, no merge-then-follow-up. Scope changes only for new information, edited on the ticket first ([details](docs/agent-rules/pr-and-linear.md)).
- One agent owns a ticket from plan to merge (plan, implement, test, independent review, fix, own `ci:land` ticket, Linear Done): no runner/lander hand-offs. Log phases with `flowlog event` (`ticketlog` is a shim). Targets: plan 5 min, implement 30 min ([details](docs/agent-rules/ticket-ownership.md)).
- Zero flaky tests: a test or stage that passes and fails on the same tree is a P0 bug. No skip/retry/loosen/quarantine; root cause before any resubmit; run new or changed tests 20 times in a row before landing ([details](docs/agent-rules/ticket-ownership.md)).
- Branch name is the exact `gitBranchName` fetched from Linear. Never invent or shorten it.
- PR title `SA-n: <Linear title>`. Body has one `Fixes SA-n` and the all-met criteria checklist.
- Rebase onto the latest `origin/main`, squash to one commit, no merge commits. A rebase that changes no patch (same patch-id, no conflict) keeps the earlier review valid (the gate still reruns on the new head); any other rebase needs a fresh review (`ci:land` refuses with `needs_review`).
- Rewriting an owned PR branch: keep the old head, push with `--force-with-lease=<branch>:<exact remote head>`.
- Local CI ([local-ci.md](docs/local-ci.md)): rebase onto the latest origin/main first (single commit directly above it); each PR must then have a fresh local PASS receipt covering every affected task (`pnpm ci:local` on that final head; what is affected and the always-run list: docs/local-ci.md) before merge; if origin/main moves, rebase and rerun. A change whose every path is docs-only (`**/*.md` or `docs/**`, but never `AGENTS.md`, `docs/local-ci.md` or `scripts/local-ci/**`) needs a PASS receipt for the fast docs checks instead of the affected tasks; any other path runs the affected tasks.
- Install the hook per worktree with `pnpm hooks:install-local`; a normal commit runs only the fast staged-content checks, not the whole suite. Never use `--no-verify`.
- `pnpm ci:local` is the single required pass per ticket (every affected task; the fast docs checks for a docs-only change). `pnpm ci:local`, `ci:merge --execute` and `ci:land` enter the `ci` lane themselves (or run inside the lane ticket you wrapped them in, e.g. the `ci:land` form below); they queue FIFO behind other gates (no polling, no second gate). `ci:merge` also takes the merge lock and checks the merged tree.
- Only a PASS (covering every affected task, or the docs checks of a docs-only change) on an unchanged tree counts. Keep one gate at a time for a tree and reuse its valid PASS receipt. After a confirmed infrastructure outage, restore and verify the dependency before resubmitting the same commit.
- The gate fails closed without the verified cgroup (6 GiB per job, no swap, one ticket per lane) and never starts Docker, an emulator or a paid service.
- Inside one gate, stages that `scripts/local-ci/stages.json` declares independent run concurrently as lanes (each laned stage has a `lane` and a measured `memoryMiB`; `setup` and every non-mobile build are barriers that finish before any lane; the lane budgets sum to at most 4.5 GiB, the runner refuses a plan above it, and lanes never share a port variable or the database connection budget). The gate is still one `agent-resource` job with the 6 GiB cap and zero swap, still one emulator machine-wide, and still never starts an emulator, Docker or a paid service. One failing lane stops and reaps the others and the run is FAIL; only a receipt on which every declared stage passed, listed in declared order with its lane, counts ([local-ci.md](docs/local-ci.md)).
- Each implementer lands its own ready PR with one ticket: `agent-resource run --lane ci --key land-<pr>-<head> -- pnpm ci:land --pr N` (own `wanghujie/sa-<n>-*` branch only; rebases if main moved, gates, merges; result JSON via `agent-resource find --key K`). After any non-zero exit read `reason` and fix; resubmit with a new key suffix (`-r2`); codes 3 and 11: stop and report. Exit codes and rules: [local-ci.md](docs/local-ci.md). No separate CI runner. Keep unfinished or failing work in draft.
- Do not hold reviewed, tested work in draft for device/provider/deploy qualification. Record criteria, evidence, remaining gates and the PR URL on the ticket.
- Report local results and hosted CI separately. Physical-device, company-profile, iOS-hardware and hosted-provider qualification are never reported as passed.
- A scaffold pass is not feature completion.
- Workers default to `sonnet`. Use `opus` only for deep reasoning, with the reason recorded. Keep delegation bounded.

## Where details live

- Scope: [delivery-scope.md](docs/delivery-scope.md).
- Local gate and receipts: [local-ci.md](docs/local-ci.md).
- PR, merge and Linear rules: [pr-and-linear.md](docs/agent-rules/pr-and-linear.md).
- Ownership, phase log (flowlog), flaky tests: [ticket-ownership.md](docs/agent-rules/ticket-ownership.md).
- Commands and caching: [monorepo-commands.md](docs/agent-rules/monorepo-commands.md).
- Android profile: [android-device-profile.md](docs/agent-rules/android-device-profile.md); helper: [ANDROID_PERSONAL_DEVICE.md](scripts/ANDROID_PERSONAL_DEVICE.md).
- Emulator and simulation: [emulator-and-simulation.md](docs/agent-rules/emulator-and-simulation.md), [linux-recording-test-loop.md](docs/linux-recording-test-loop.md).
- Resource guard numbers: [workstation-resource-guard.md](docs/components/workstation-resource-guard.md).
- Models and orchestration: [models-and-orchestration.md](docs/agent-rules/models-and-orchestration.md).
- Repository workflow overview: [repository-workflow.md](docs/repository-workflow.md).
- Mobile app conventions: [apps/mobile/CLAUDE.md](apps/mobile/CLAUDE.md).
