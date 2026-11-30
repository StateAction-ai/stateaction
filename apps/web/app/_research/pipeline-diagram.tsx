"use client";

import { useEffect, useId, useState } from "react";
import {
  Camera,
  CloudUpload,
  Cpu,
  Hand,
  Layers,
  MonitorPlay,
  Pause,
  Play,
  Sparkles,
  Zap,
} from "lucide-react";
import styles from "./research.module.css";

type StageKey =
  | "capture"
  | "prepare"
  | "segment"
  | "caption"
  | "pose"
  | "review";

type Phase = {
  id: number;
  code: string;
  label: string;
  detail: string;
  gpuStatus: string;
  gpuActive: boolean;
  gpuBars: number;
  activeNodes: readonly StageKey[];
  doneNodes: readonly StageKey[];
  activeEdges: readonly ("ingest" | "fork" | "branch" | "join")[];
};

const PHASES: readonly Phase[] = [
  {
    id: 0,
    code: "01 / 05",
    label: "Capture",
    detail: "Recording egocentric video and timestamps on the device.",
    gpuStatus: "No GPUs running",
    gpuActive: false,
    gpuBars: 0,
    activeNodes: ["capture"],
    doneNodes: [],
    activeEdges: ["ingest"],
  },
  {
    id: 1,
    code: "02 / 05",
    label: "Prepare on Render",
    detail:
      "Storing the raw video, planning clips, and starting workflow jobs.",
    gpuStatus: "Starting GPUs",
    gpuActive: false,
    gpuBars: 1,
    activeNodes: ["prepare"],
    doneNodes: ["capture"],
    activeEdges: ["fork"],
  },
  {
    id: 2,
    code: "03 / 05",
    label: "Segment and track hands",
    detail:
      "Modal runs the clips in parallel, finding action segments and tracking hand joints.",
    gpuStatus: "GPUs running",
    gpuActive: true,
    gpuBars: 5,
    activeNodes: ["segment", "pose"],
    doneNodes: ["capture", "prepare"],
    activeEdges: ["branch"],
  },
  {
    id: 3,
    code: "04 / 05",
    label: "Caption",
    detail: "Each action segment gets a caption while hand tracking finishes.",
    gpuStatus: "GPUs running",
    gpuActive: true,
    gpuBars: 4,
    activeNodes: ["caption", "pose"],
    doneNodes: ["capture", "prepare", "segment"],
    activeEdges: ["join"],
  },
  {
    id: 4,
    code: "05 / 05",
    label: "Review in browser",
    detail:
      "Review the video, timeline, captions, and hand overlay in the browser. The GPUs shut down.",
    gpuStatus: "No GPUs running",
    gpuActive: false,
    gpuBars: 0,
    activeNodes: ["review"],
    doneNodes: ["capture", "prepare", "segment", "caption", "pose"],
    activeEdges: [],
  },
];

const PHASE_DURATION_MS = 2300;
const CLIP_LANES = ["Clip 01", "Clip 02", "Clip 03", "… Clip N"] as const;

function nodeState(phase: Phase, key: StageKey): "active" | "done" | "idle" {
  if (phase.activeNodes.includes(key)) return "active";
  if (phase.doneNodes.includes(key)) return "done";
  return "idle";
}

function StraightConnector({
  active,
  animated,
  accent = "lime",
}: {
  active: boolean;
  animated: boolean;
  accent?: "lime" | "teal";
}) {
  const uid = useId().replace(/:/g, "");
  const pathId = `edge-${uid}`;
  return (
    <div
      className={styles.edgeConnector}
      data-active={active}
      data-accent={accent}
      aria-hidden="true"
    >
      <svg viewBox="0 0 56 36" preserveAspectRatio="none">
        <path
          id={pathId}
          d="M 0 18 L 50 18"
          className={styles.edgeTrack}
          fill="none"
        />
        <path d="M 0 18 L 50 18" className={styles.edgeStream} fill="none" />
        <path
          d="M 45 12 L 53 18 L 45 24"
          className={styles.edgeArrow}
          fill="none"
        />
        {active && animated ? (
          <circle r="3.5" className={styles.edgePacket}>
            <animateMotion dur="0.95s" repeatCount="indefinite">
              <mpath href={`#${pathId}`} />
            </animateMotion>
          </circle>
        ) : null}
      </svg>
    </div>
  );
}

function BranchConnector({
  kind,
  active,
  animated,
}: {
  kind: "fork" | "join";
  active: boolean;
  animated: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const topId = `${kind}-top-${uid}`;
  const bottomId = `${kind}-bottom-${uid}`;
  const topPath =
    kind === "fork"
      ? "M 0 110 C 26 110, 22 92, 52 92"
      : "M 0 92 C 28 92, 24 110, 52 110";
  const bottomPath =
    kind === "fork"
      ? "M 0 110 C 26 110, 22 182, 52 182"
      : "M 0 182 C 28 182, 24 110, 52 110";

  return (
    <div
      className={styles.branchConnector}
      data-active={active}
      aria-hidden="true"
    >
      <svg viewBox="0 0 56 220" preserveAspectRatio="none">
        <path id={topId} d={topPath} className={styles.edgeTrack} fill="none" />
        <path
          id={bottomId}
          d={bottomPath}
          className={styles.edgeTrack}
          fill="none"
        />
        <path
          d={topPath}
          className={`${styles.edgeStream} ${styles.edgeLime}`}
          fill="none"
        />
        <path
          d={bottomPath}
          className={`${styles.edgeStream} ${styles.edgeTeal}`}
          fill="none"
        />
        {kind === "fork" ? (
          <>
            <path
              d="M 47 87 L 54 92 L 47 97"
              className={styles.edgeArrow}
              fill="none"
            />
            <path
              d="M 47 177 L 54 182 L 47 187"
              className={styles.edgeArrowTeal}
              fill="none"
            />
          </>
        ) : (
          <path
            d="M 47 104 L 54 110 L 47 116"
            className={styles.edgeArrow}
            fill="none"
          />
        )}
        {active && animated ? (
          <>
            <circle r="3.5" className={styles.edgePacket}>
              <animateMotion dur="0.95s" repeatCount="indefinite">
                <mpath href={`#${topId}`} />
              </animateMotion>
            </circle>
            <circle r="3.5" className={styles.edgePacketTeal}>
              <animateMotion dur="0.95s" begin="0.14s" repeatCount="indefinite">
                <mpath href={`#${bottomId}`} />
              </animateMotion>
            </circle>
          </>
        ) : null}
      </svg>
    </div>
  );
}

export function PipelineDiagram() {
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [selectionTick, setSelectionTick] = useState(0);
  const [playing, setPlaying] = useState(true);

  const selectPhase = (index: number) => {
    setPhaseIndex(index);
    setSelectionTick((tick) => tick + 1);
  };

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPlaying(false);
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setPhaseIndex((prev) => (prev + 1) % PHASES.length);
    }, PHASE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [playing, phaseIndex, selectionTick]);

  const phase = PHASES[phaseIndex]!;
  const modalActive =
    phase.activeNodes.includes("segment") ||
    phase.activeNodes.includes("caption") ||
    phase.activeNodes.includes("pose");

  return (
    <section
      id="pipeline"
      className={`${styles.inner} ${styles.workflow}`}
      aria-labelledby="workflow-title"
    >
      <div className={styles.workflowIntro}>
        <div>
          <h2 id="workflow-title">How the pipeline works</h2>
          <p>
            Render runs the web app and the workflow, and you can rerun a single
            stage. Modal processes clips in parallel on GPUs that shut down when
            idle. Each stage is a Python module, so you can swap a model or add
            a stage.
          </p>
        </div>
        <button
          type="button"
          className={styles.playbackToggle}
          onClick={() => setPlaying((value) => !value)}
          aria-pressed={playing}
        >
          {playing ? (
            <>
              <Pause aria-hidden="true" size={14} />
              Pause flow
            </>
          ) : (
            <>
              <Play aria-hidden="true" size={14} />
              Play flow
            </>
          )}
        </button>
      </div>

      <div
        className={styles.pipelineCanvas}
        data-playing={playing}
        data-phase={phase.id}
      >
        <div className={styles.pipelineTelemetry}>
          <div className={styles.telemetryLeft}>
            <span className={styles.liveDot} data-playing={playing} />
            <span className={styles.phaseCode}>{phase.code}</span>
            <strong className={styles.phaseLabel}>{phase.label}</strong>
          </div>
          <div className={styles.gpuMeter} data-active={phase.gpuActive}>
            <Zap aria-hidden="true" size={13} />
            <span className={styles.gpuMeterText}>{phase.gpuStatus}</span>
            <span className={styles.gpuBars} aria-hidden="true">
              {[0, 1, 2, 3, 4].map((bar) => (
                <i
                  key={bar}
                  data-lit={bar < phase.gpuBars}
                  style={{ animationDelay: `${bar * 110}ms` }}
                />
              ))}
            </span>
          </div>
        </div>

        <div className={styles.pipelineDiagramGrid}>
          {/* Stage 1: Capture */}
          <button
            type="button"
            onClick={() => selectPhase(0)}
            className={styles.stageCard}
            data-state={nodeState(phase, "capture")}
            aria-current={
              nodeState(phase, "capture") === "active" ? "step" : undefined
            }
          >
            <div className={styles.stageMeta}>
              <Camera aria-hidden="true" size={14} />
              <span>DEVICE</span>
            </div>
            <strong>Capture</strong>
            <p>Android app or your own egocentric capture device</p>
            <div className={styles.stageProgress} aria-hidden="true">
              <span key={`capture-${phase.id}-${selectionTick}`} />
            </div>
          </button>

          <StraightConnector
            active={phase.activeEdges.includes("ingest")}
            animated={playing}
          />

          {/* Stage 2: Upload & prepare (Render) */}
          <button
            type="button"
            onClick={() => selectPhase(1)}
            className={styles.stageCard}
            data-state={nodeState(phase, "prepare")}
            aria-current={
              nodeState(phase, "prepare") === "active" ? "step" : undefined
            }
          >
            <div className={styles.stageMeta}>
              <CloudUpload aria-hidden="true" size={14} />
              <span>RENDER</span>
            </div>
            <strong>Upload &amp; prepare</strong>
            <p>Store raw video, plan clips, and start jobs</p>
            <div className={styles.stageProgress} aria-hidden="true">
              <span key={`prepare-${phase.id}-${selectionTick}`} />
            </div>
          </button>

          <BranchConnector
            kind="fork"
            active={phase.activeEdges.includes("fork")}
            animated={playing}
          />

          {/* Stage 3: Modal GPUs */}
          <div className={styles.modalCluster} data-active={modalActive}>
            <div className={styles.modalClusterHeader}>
              <div className={styles.modalClusterTitle}>
                <Cpu aria-hidden="true" size={14} />
                <span>Modal GPUs</span>
              </div>
              <div
                className={styles.clipLanes}
                aria-label="Clips processed in parallel"
              >
                {CLIP_LANES.map((lane, index) => (
                  <span
                    key={lane}
                    className={styles.clipLanePill}
                    data-active={modalActive}
                    style={{ animationDelay: `${index * 140}ms` }}
                  >
                    {lane}
                  </span>
                ))}
              </div>
            </div>

            <div className={styles.modalTracks}>
              <div className={styles.modalTopTrack}>
                <button
                  type="button"
                  onClick={() => selectPhase(2)}
                  className={styles.stageCard}
                  data-state={nodeState(phase, "segment")}
                  aria-current={
                    nodeState(phase, "segment") === "active"
                      ? "step"
                      : undefined
                  }
                >
                  <div className={styles.stageMeta}>
                    <Layers aria-hidden="true" size={14} />
                    <span>MODAL GPU</span>
                  </div>
                  <strong>Segment actions</strong>
                  <p>Detect start &amp; end boundaries per clip</p>
                  <div className={styles.stageProgress} aria-hidden="true">
                    <span key={`segment-${phase.id}-${selectionTick}`} />
                  </div>
                </button>

                <StraightConnector
                  active={phase.activeEdges.includes("branch")}
                  animated={playing}
                />

                <button
                  type="button"
                  onClick={() => selectPhase(3)}
                  className={styles.stageCard}
                  data-state={nodeState(phase, "caption")}
                  aria-current={
                    nodeState(phase, "caption") === "active"
                      ? "step"
                      : undefined
                  }
                >
                  <div className={styles.stageMeta}>
                    <Sparkles aria-hidden="true" size={14} />
                    <span>MODAL GPU</span>
                  </div>
                  <strong>Caption actions</strong>
                  <p>Describe each detected action segment</p>
                  <div className={styles.stageProgress} aria-hidden="true">
                    <span key={`caption-${phase.id}-${selectionTick}`} />
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={() => selectPhase(2)}
                className={`${styles.stageCard} ${styles.poseCard}`}
                data-state={nodeState(phase, "pose")}
                data-accent="teal"
                aria-current={
                  nodeState(phase, "pose") === "active" ? "step" : undefined
                }
              >
                <div className={styles.stageMeta}>
                  <Hand aria-hidden="true" size={14} />
                  <span>MODAL CPU / GPU</span>
                </div>
                <strong>Estimate hand pose</strong>
                <p>
                  Track 21 hand joints alongside segmentation and captioning
                </p>
                <div className={styles.stageProgress} aria-hidden="true">
                  <span key={`pose-${phase.id}-${selectionTick}`} />
                </div>
              </button>
            </div>
          </div>

          <BranchConnector
            kind="join"
            active={phase.activeEdges.includes("join")}
            animated={playing}
          />

          {/* Stage 4: Review in browser (Render) */}
          <button
            type="button"
            onClick={() => selectPhase(4)}
            className={styles.stageCard}
            data-state={nodeState(phase, "review")}
            aria-current={
              nodeState(phase, "review") === "active" ? "step" : undefined
            }
          >
            <div className={styles.stageMeta}>
              <MonitorPlay aria-hidden="true" size={14} />
              <span>RENDER</span>
            </div>
            <strong>Review in browser</strong>
            <p>Video, action timeline, captions &amp; hand overlay</p>
            <div className={styles.stageProgress} aria-hidden="true">
              <span key={`review-${phase.id}-${selectionTick}`} />
            </div>
          </button>
        </div>

        <div className={styles.pipelineFooter}>
          <p className={styles.phaseDetail}>{phase.detail}</p>
          <div
            className={styles.phaseDots}
            role="group"
            aria-label="Pipeline stages"
          >
            {PHASES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={item.id === phase.id ? "step" : undefined}
                aria-label={`${item.code} ${item.label}`}
                className={styles.phaseDot}
                data-active={item.id === phase.id}
                onClick={() => selectPhase(item.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
