"use client";
/** Átomo ASCII animado — 3 órbitas, 3 elétrons, núcleo pulsando (modo Work/Code). */
import { useEffect, useRef } from "react";
const RING = ["·", ":", "+", "*"];
const CORE = ["◉", "●", "◉"];
export function AsciiAtom({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const CELL = 12; let raf = 0; let last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const mono = `600 ${Math.round(10 * dpr)}px ui-monospace, "DejaVu Sans Mono", monospace`;
    const resize = () => { const w = Math.floor(innerWidth * dpr), h = Math.floor(innerHeight * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
    resize(); addEventListener("resize", resize);
    const t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 42) return;
      last = now; resize();
      const W = cv.width, H = cv.height, t = (now - t0) / 1000, cell = CELL * dpr;
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.34;
      ctx.clearRect(0, 0, W, H); ctx.font = mono; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const orbits = [{ a: t * 0.9, tilt: 0, rx: 1, ry: .34 }, { a: -t * .7, tilt: 1.05, rx: .92, ry: .30 }, { a: t * .55, tilt: 2.1, rx: .82, ry: .26 }];
      for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
        const nx = (x - cx) / R, ny = (y - cy) / R; let best = 9;
        for (const o of orbits) { const c = Math.cos(o.tilt), s = Math.sin(o.tilt); const rx = nx * c + ny * s, ry = -nx * s + ny * c; const d = Math.sqrt((rx / o.rx) ** 2 + (ry / o.ry) ** 2) - 1; if (Math.abs(d) < best) best = Math.abs(d); }
        if (Math.sqrt(nx * nx + ny * ny) < .12) { const p = .55 + .45 * Math.sin(t * 2.4); ctx.globalAlpha = .5 + p * .5; ctx.fillStyle = color; ctx.fillText(CORE[Math.floor((p + 1) * 1.4) % 3], x, y); continue; }
        if (best < .085) { const idx = Math.min(3, Math.floor((.085 - best) / .022)); ctx.globalAlpha = .16 + idx * .1; ctx.fillStyle = color; ctx.fillText(RING[idx], x, y); }
      }
      for (const o of orbits) for (let tr = 0; tr < 5; tr++) {
        const a = o.a - tr * .12, ex = Math.cos(a) * o.rx * R, ey = Math.sin(a) * o.ry * R;
        const c = Math.cos(o.tilt), s = Math.sin(o.tilt);
        ctx.globalAlpha = tr === 0 ? .95 : .5 - tr * .09; ctx.fillStyle = color;
        ctx.fillText(tr === 0 ? "✦" : "·", Math.round((cx + ex * c - ey * s) / cell) * cell, Math.round((cy + ex * s + ey * c) / cell) * cell);
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", resize); };
  }, [color]);
  return <canvas ref={ref} className="ascii-waves" aria-hidden="true" />;
}
