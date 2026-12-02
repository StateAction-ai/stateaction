"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_ORBIT_CAMERA,
  render3DHandScene,
  type OrbitCamera,
  type RenderableHand,
} from "../../lib/review/hand-mesh-render";

export function Hand3DPanel({
  hands,
  failed,
}: {
  hands: readonly RenderableHand[];
  failed: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [camera, setCamera] = useState<OrbitCamera>(DEFAULT_ORBIT_CAMERA);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: 420,
    h: 320,
  });
  const dragRef = useRef<{
    x: number;
    y: number;
    yaw: number;
    pitch: number;
  } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      setSize({
        w: Math.round(rect.width),
        h: Math.round(rect.height),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      setCamera((prev) => ({
        ...prev,
        zoom: Math.max(0.45, Math.min(3.5, prev.zoom * factor)),
      }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr =
      typeof window !== "undefined"
        ? Math.min(window.devicePixelRatio || 1, 2)
        : 1;
    const pw = Math.max(1, Math.round(size.w * dpr));
    const ph = Math.max(1, Math.round(size.h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    render3DHandScene(ctx, size.w, size.h, failed ? [] : hands, camera);
    ctx.restore();
  }, [hands, failed, camera, size]);

  const has3d =
    !failed &&
    hands.some((h) => h.points3d && h.points3d.some((p) => p !== null));

  return (
    <div
      ref={hostRef}
      data-testid="hand-3d-panel"
      className="relative h-full min-h-[220px] w-full select-none overflow-hidden border-t border-white/10 bg-[#0b0f19] lg:border-t-0 lg:border-l"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = {
          x: e.clientX,
          y: e.clientY,
          yaw: camera.yaw,
          pitch: camera.pitch,
        };
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        if (!drag) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        setCamera((prev) => ({
          ...prev,
          yaw: drag.yaw + dx * 0.01,
          pitch: Math.max(-1.25, Math.min(1.25, drag.pitch + dy * 0.01)),
        }));
      }}
      onPointerUp={(e) => {
        if (dragRef.current) {
          dragRef.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onDoubleClick={() => setCamera(DEFAULT_ORBIT_CAMERA)}
    >
      <canvas
        ref={canvasRef}
        aria-label="3D hand render"
        className="absolute inset-0 block h-full w-full cursor-grab active:cursor-grabbing"
      />
      <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2 text-[11px] font-semibold text-[#e2e8f0]">
        <span className="rounded-md border border-white/10 bg-[rgba(10,12,18,.68)] px-2 py-0.5 backdrop-blur-md">
          3D hand render
        </span>
        <span className="flex items-center gap-1 rounded-md border border-white/10 bg-[rgba(10,12,18,.68)] px-2 py-0.5 text-[10px] text-[#cbd5e1]">
          <span className="inline-block h-2 w-2 rounded-full bg-[#6ba8f5]" />L
          <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#f09072]" />
          R
        </span>
      </div>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onClick={() => setCamera(DEFAULT_ORBIT_CAMERA)}
        className="absolute top-2.5 right-3 rounded-md border border-white/15 bg-[rgba(10,12,18,.72)] px-2 py-0.5 text-[11px] font-medium text-[#e2e8f0] hover:bg-white/15"
      >
        Reset view
      </button>
      {!has3d ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-xs text-[#94a3b8]">
          {failed ? "Hand pose failed on this frame" : "No 3D hands in frame"}
        </div>
      ) : null}
      <div className="pointer-events-none absolute bottom-2 left-3 text-[10px] text-[#94a3b8]/80">
        Drag to orbit · Scroll to zoom
      </div>
    </div>
  );
}
