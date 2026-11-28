"use client";
/**
 * Ondas ASCII — o "wallpaper vivo" do modo Code, no estilo do Claude Desktop:
 * um campo de caracteres (·:+*#) desenhado em canvas, com duas ondas seno
 * sobrepostas que se movem em direções diferentes. Barato de propósito:
 * grid de células grandes (14px), 24 fps, pausa fora de foco, respeita o
 * tema (usa as cores da paleta) e o motion off.
 */
import { useEffect, useRef } from "react";

const CHARS = ["·", "·", ":", "+", "*", "#"];   // densidade crescente

export function AsciiWaves({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const CELL = 14;
    let raf = 0;
    let last = 0;
    const mono = '600 11px ui-monospace, "DejaVu Sans Mono", monospace';

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.floor(window.innerWidth * dpr);
      const h = Math.floor(window.innerHeight * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 42) return;   // ~24 fps
      last = now;
      resize();
      const W = cv.width;
      const H = cv.height;
      const t = (now - t0) / 1000;
      const cell = CELL * Math.min(window.devicePixelRatio || 1, 1.5);
      ctx.clearRect(0, 0, W, H);
      ctx.font = mono;
      for (let y = 0; y < H; y += cell) {
        for (let x = 0; x < W; x += cell) {
          // duas ondas: diagonal lenta + vertical rápida
          const w1 = Math.sin((x / W) * 6.2 + t * 0.9 + (y / H) * 3.1);
          const w2 = Math.sin((y / H) * 4.4 - t * 0.5);
          const v = (w1 + w2) / 2;                        // -1..1
          const idx = Math.floor(((v + 1) / 2) * (CHARS.length - 1) + 0.001);
          const ch = CHARS[Math.min(CHARS.length - 1, idx)];
          const a = 0.05 + Math.max(0, v) * 0.22;         // crista acende
          ctx.fillStyle = color;
          ctx.globalAlpha = a;
          ctx.fillText(ch, x, y);
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [color]);

  return <canvas ref={ref} className="ascii-waves" aria-hidden="true" />;
}
