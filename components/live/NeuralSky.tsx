"use client";

import { useEffect } from "react";
import { hash, rgba, useCanvasScene, type DrawScene, type Rgb } from "./useCanvasScene";

const NODES = Array.from({ length: 130 }, (_, i) => ({
  x: hash(i * 3 + 1),
  y: hash(i * 7 + 2),
  vx: (hash(i * 11 + 3) - 0.5) * 0.034,
  vy: (hash(i * 13 + 4) - 0.5) * 0.034
}));

const pointer = { x: -1e4, y: -1e4 };
const wrap = (v: number, max: number) => ((v % max) + max) % max;

/** A slowly drifting network: linked nodes, signals running along some links, lines to the cursor. */
const drawNetwork: DrawScene = (ctx, w, h, t, c) => {
  const count = Math.round(Math.max(55, Math.min(NODES.length, (w * h) / 14000)));
  const reach = Math.max(105, Math.min(160, w * 0.24));
  const strength = c.dark ? 1 : 0.55;
  const signal: Rgb = c.dark ? c.accent : c.accent2;
  const points = NODES.slice(0, count).map((n) => ({ x: wrap(n.x * w + n.vx * t, w), y: wrap(n.y * h + n.vy * t, h) }));
  const px = pointer.x - ctx.canvas.getBoundingClientRect().left;
  const py = pointer.y - ctx.canvas.getBoundingClientRect().top;

  ctx.lineWidth = 1;
  points.forEach((a, i) => {
    for (let j = i + 1; j < points.length; j++) {
      const b = points[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d >= reach) continue;
      const near = 1 - d / reach;
      ctx.strokeStyle = rgba(c.accent2, near * 0.4 * strength);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (t && (i * 7 + j) % 23 === 0) {
        const f = (t / 1600 + i * 0.13) % 1;
        ctx.fillStyle = rgba(signal, near);
        ctx.beginPath();
        ctx.arc(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 2, 0, 6.283);
        ctx.fill();
      }
    }
    const m = Math.hypot(a.x - px, a.y - py);
    if (m < 190) {
      ctx.strokeStyle = rgba(signal, (1 - m / 190) * 0.7);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    const lit = i % 9 === 0;
    const violet = !lit && i % 5 === 0;
    ctx.fillStyle = rgba(lit ? signal : violet ? c.accent2 : c.ink, 0.85 * strength);
    ctx.beginPath();
    ctx.arc(a.x, a.y, lit || violet ? 2.4 : 1.4, 0, 6.283);
    ctx.fill();
  });
};

export function NeuralSky() {
  const ref = useCanvasScene(drawNetwork);

  // the canvas sits behind the text, so the cursor is followed on the window
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };
    const leave = () => {
      pointer.x = -1e4;
      pointer.y = -1e4;
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", leave);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", leave);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={ref} className="live-canvas" aria-hidden="true" />;
}
