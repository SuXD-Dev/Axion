"use client";
/**
 * KurageField (v1.3) — oceano de ÁGUAS-VIVAS em ASCII, o fundo vivo do Axion.
 *
 * "kurage" (くらげ) = água-viva. Inspiração: o Kurage Dashboard da HorizonX — a
 * gente estudou o visual (galeria pública) e reescreveu do zero em canvas 2D,
 * sem copiar código: as medusas são modeladas aqui, célula a célula.
 *
 *   · cada medusa é um MODELO: sino (meia elipse) + tentáculos pendurados,
 *     desenhados GLIFO a glifo numa grade monoespaçada (s o t x X S % @ 8);
 *   · o sino PULSA (contração de nado) e a medusa sobe um pouco a cada pulso —
 *     nada de loop looping: cada uma tem fase, escala e profundidade próprias;
 *   · a cor vem da PALETA ativa (--c-primary → --c-accent), com brilho extra
 *     no glifo mais denso (mistura com --c-text): o tema muda, o mar muda;
 *   · CLIQUE/tap = RAIO (o pedido do v1.2 segue vivo): polilinha serrilhada
 *     do topo da tela até o clique + clarão + ONDA DE CHOQUE que empurra as
 *     medusas pra longe e acende fagulhas;
 *   · modo Work (code): o mar acorda — medusas mais vivas, pulsos mais rápidos,
 *     fagulhas extras e o raio ganha força (via evento "axion-workmode");
 *   · 30 fps, DPR limitado, pausa fora de foco; prefers-reduced-motion ou
 *     movimento "calmo": um quadro estático, raio reto sem serrilhado.
 */
import { useEffect, useRef } from "react";

type RGB = [number, number, number];

const RAMP = [".", ":", "s", "o", "t", "x", "X", "S", "O", "%", "@", "8"];
const CELL = 11; // px lógicos por glifo
const BOLT_MS = 460;

function readColor(name: string, fallback: RGB): RGB {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (v.startsWith("#")) {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join("") : v.slice(1);
    const n = parseInt(h, 16);
    if (!Number.isNaN(n)) return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return fallback;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

interface Jelly {
  /** ancoragem relativa (0..1) + deriva em torno dela */
  ax: number; ay: number;
  scale: number;
  /** 0 = perto (forte), 1 = longe (apagado) */
  depth: number;
  /** 0 = cor do tema, 1 = acento */
  hue: number;
  phase: number;
  pulseMs: number;
  tent: number;
  seed: number;
  /** empurrão da onda de choque (px, decai) */
  sx: number; sy: number;
}

const JELLIES: Jelly[] = [
  { ax: 0.14, ay: 0.26, scale: 1.25, depth: 0.05, hue: 0.0, phase: 0.0, pulseMs: 3400, tent: 7, seed: 1.7, sx: 0, sy: 0 },
  { ax: 0.86, ay: 0.20, scale: 0.95, depth: 0.45, hue: 0.6, phase: 2.1, pulseMs: 4200, tent: 6, seed: 4.2, sx: 0, sy: 0 },
  { ax: 0.50, ay: 0.86, scale: 1.10, depth: 0.62, hue: 0.85, phase: 4.4, pulseMs: 3900, tent: 8, seed: 7.9, sx: 0, sy: 0 },
  { ax: 0.10, ay: 0.82, scale: 0.72, depth: 0.50, hue: 0.75, phase: 1.3, pulseMs: 4600, tent: 5, seed: 2.8, sx: 0, sy: 0 },
  { ax: 0.90, ay: 0.74, scale: 0.80, depth: 0.30, hue: 0.35, phase: 5.2, pulseMs: 3600, tent: 6, seed: 9.1, sx: 0, sy: 0 },
];

/** fagulha solta (mar de fundo + explosão do clique) */
interface Spark { x: number; y: number; ch: string; born: number; life: number; }

export function KurageField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0, H = 0, DPR = 1;
    let pal = { primary: readColor("--c-primary", [0.302, 0.639, 1]), accent: readColor("--c-accent", [0.706, 0.561, 1]), text: readColor("--c-text", [0.92, 0.95, 1]) };
    let workTarget = 0;
    let workMode = 0;

    let bolt: { pts: { x: number; y: number }[]; t0: number } | null = null;
    let shock = { x: 0, y: 0, t0: -10 };
    const sparks: Spark[] = [];

    // ---------- paleta ----------
    const paintPal = () => {
      pal = {
        primary: readColor("--c-primary", pal.primary),
        accent: readColor("--c-accent", pal.accent),
        text: readColor("--c-text", pal.text),
      };
      if (reduced) frame(perfNow()); // quadro estático: repinta com cores novas
    };
    const palIv = window.setInterval(paintPal, 1500);
    paintPal();

    // ---------- modo Work ----------
    const onWork = (ev: Event) => {
      workTarget = (ev as CustomEvent).detail === "code" ? 1 : 0;
    };
    window.addEventListener("axion-workmode", onWork as EventListener);

    // ---------- dimensões ----------
    const resize = () => {
      DPR = Math.min(window.devicePixelRatio || 1, 1.25) * 0.9;
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.max(2, Math.floor(W * DPR));
      cv.height = Math.max(2, Math.floor(H * DPR));
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      if (reduced) frame(perfNow());
    };
    resize();
    window.addEventListener("resize", resize);

    // ---------- raio + onda de choque ----------
    const onDown = (ev: PointerEvent) => {
      const x = ev.clientX;
      const y = ev.clientY;
      shock = { x, y, t0: perfNow() / 1000 };
      if (reduced) return; // sem raio no modo estático — só o empurrão já foi dado
      const segs = 9;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const mid = i === 0 || i === segs ? 0 : (1 - Math.abs(f - 0.55)) * (Math.random() - 0.5) * W * 0.05;
        pts.push({ x: x * f + mid, y: y * f });
      }
      bolt = { pts, t0: perfNow() };
      // fagulhas de impacto
      const n = 10 + Math.round(workMode * 8);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 60 + 8;
        sparks.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, ch: RAMP[3 + (Math.random() * 9 | 0)], born: perfNow(), life: 500 + Math.random() * 400 });
      }
    };
    window.addEventListener("pointerdown", onDown, { passive: true });

    const perfNow = () => performance.now();

    // ---------- render de uma medusa ----------
    const drawJelly = (j: Jelly, tSec: number, alphaBoost: number) => {
      const work = workMode;
      const driftX = Math.sin(tSec * 0.13 + j.seed) * W * 0.02;
      const driftY = Math.cos(tSec * 0.1 + j.seed * 1.4) * H * 0.022;
      const pulse = (perfNow() / j.pulseMs + j.phase) % 1;
      // contração do sino: 0→1→0 nos primeiros 35% do ciclo (nado), subida junto
      const kick = pulse < 0.35 ? Math.sin((pulse / 0.35) * Math.PI) : 0;
      const rise = -kick * H * 0.014;
      const shrink = 1 - 0.16 * kick;

      const px = j.ax * W + driftX + j.sx;
      const py = j.ay * H + driftY + j.sy + rise;
      const R = Math.min(W, H) * 0.11 * j.scale; // raio do sino (px)
      const rw = R * (2 - shrink) * 0.92;
      const rh = R * shrink;

      const base = mix(pal.primary, pal.accent, j.hue);
      const depthA = (1 - j.depth * 0.55) * (0.85 + work * 0.15) * alphaBoost;

      // clarão atrás do sino (barato: UM gradiente radial)
      const glow = ctx.createRadialGradient(px, py, 0, px, py, R * 2.1);
      const gcol = (c: RGB, a: number) => `rgba(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0},${a})`;
      glow.addColorStop(0, gcol(base, 0.13 * depthA));
      glow.addColorStop(1, gcol(base, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(px - R * 2.1, py - R * 2.1, R * 4.2, R * 4.2);

      ctx.font = `${CELL}px "JetBrains Mono", "Geist Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // ---- sino: cúpula com ARO DENSO (silhueta legível) + miolo ralo ----
      const cols = Math.ceil(rw / CELL);
      const rows = Math.ceil(rh / CELL);
      for (let gx = -cols; gx <= cols; gx++) {
        for (let gy = -rows; gy <= 0; gy++) {
          const nx = (gx * CELL) / rw;
          const ny = (gy * CELL) / rh;
          const d = nx * nx + ny * ny; // elipse: 1 = borda
          if (d > 1) continue;
          // aro: banda fina e BRILHANTE em d≈0.96 — a silhueta do sino
          const rim = Math.exp(-Math.pow((d - 0.93) * 7.5, 2));
          const n = Math.abs(Math.sin(j.seed * 9.7 + gx * 3.1 + gy * 7.3));
          let inten = rim * (0.82 + n * 0.18) + (1 - rim) * (0.14 + n * 0.3);
          // ápice da cúpula acende
          inten += Math.exp(-Math.pow(nx * 2.2, 2)) * Math.exp(-Math.pow((ny + 1) * 1.6, 2)) * 0.5;
          if (d > 0.985) inten *= 0.35; // desmancha suave fora
          if (inten <= 0.06) continue;
          const hot = Math.min(1, inten * (0.7 + work * 0.2));
          const col = inten > 0.8 ? mix(base, pal.text, 0.78) : inten > 0.5 ? mix(base, pal.text, 0.3) : base;
          ctx.fillStyle = gcol(col, Math.min(0.95, inten * depthA));
          // aro usa os glifos mais densos; miolo, os leves — a forma lê de longe
          const ch = rim > 0.45 ? RAMP[8 + ((n * 4) | 0)] : RAMP[(Math.min(7, inten * 7.5) | 0)];
          const wob = Math.sin(tSec * (0.6 + work) + gx * 0.8 + j.seed) * CELL * 0.08 * (1 - (-gy / rows || 1) * 0.6);
          ctx.fillText(ch, px + gx * CELL + wob, py + gy * CELL + n * CELL * 0.18);
        }
      }

      // ---- tentáculos: fios contínuos com balanço, afinando pra ponta ----
      const sway = (0.55 + work * 0.5) * CELL;
      for (let k = 0; k < j.tent; k++) {
        const fx = ((k + 0.5) / j.tent) * 2 - 1; // -1..1
        const bx = px + fx * rw * 0.8;
        const len = Math.round((R * (2.2 + ((k * j.seed) % 10) / 9)) / CELL);
        for (let gy = 1; gy <= len; gy++) {
          const drop = gy / len;
          const wave = Math.sin(tSec * (0.9 + work * 0.7) + gy * 0.4 + k * 1.9 + j.phase) * sway * drop;
          const n = Math.abs(Math.sin(j.seed * 5.3 + gy * 2.7 + k * 1.1));
          // ponta rala (raro), raiz sempre: fio CONTÍNUO, sem "chuva" de pontos
          if (drop > 0.72 && n < 0.55) continue;
          const inten = (1 - drop * 0.8) * (0.55 + n * 0.4);
          const col = inten > 0.62 ? mix(base, pal.text, 0.45) : base;
          ctx.fillStyle = gcol(col, inten * depthA * 0.85);
          const ch = RAMP[(Math.max(2, (inten * 6.5) | 0))];
          ctx.fillText(ch, bx + wave, py + gy * CELL);
        }
      }
    };

    // ---------- quadro ----------
    const frame = (now: number) => {
      ctx.clearRect(0, 0, W, H);
      const tSec = now / 1000;

      // poeira de fundo: fagulhas fixas piscando
      const dustN = Math.round((W * H) / 26000) + 8;
      ctx.font = `${CELL}px "JetBrains Mono", "Geist Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < dustN; i++) {
        const n = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        const n2 = Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1;
        const tw = 0.5 + 0.5 * Math.sin(tSec * (0.4 + n) + i * 1.7);
        const a = 0.03 + tw * (0.06 + workMode * 0.05);
        ctx.fillStyle = `rgba(${(pal.text[0] * 255) | 0},${(pal.text[1] * 255) | 0},${(pal.text[2] * 255) | 0},${a})`;
        ctx.fillText(n > 0.8 ? "·" : ".", n2 * W, n * H);
      }

      // onda de choque: empurrão nas medusas (decai ~0.9s)
      const age = tSec - shock.t0;
      if (shock.t0 > 0 && age < 0.9) {
        const force = (1 - age / 0.9) * Math.min(W, H) * 0.05 * (1 + workMode * 0.5);
        for (const j of JELLIES) {
          const dx = j.ax * W - shock.x;
          const dy = j.ay * H - shock.y;
          const d = Math.hypot(dx, dy) + 1;
          const f = force * Math.max(0, 1 - d / (Math.min(W, H) * 0.55));
          j.sx = (dx / d) * f;
          j.sy = (dy / d) * f;
        }
      } else {
        for (const j of JELLIES) { j.sx *= 0.86; j.sy *= 0.86; }
      }

      const nShow = W < 640 ? 3 : JELLIES.length;
      for (let i = 0; i < nShow; i++) drawJelly(JELLIES[i], tSec, 1);

      // fagulhas de impacto
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        const k = (now - s.born) / s.life;
        if (k >= 1) { sparks.splice(i, 1); continue; }
        const a = (1 - k) * 0.8;
        ctx.fillStyle = `rgba(${(pal.text[0] * 255) | 0},${(pal.text[1] * 255) | 0},${(pal.text[2] * 255) | 0},${a})`;
        ctx.fillText(s.ch, s.x + Math.sin(k * 9 + i) * 3, s.y - k * 26);
      }

      // raio
      if (bolt) {
        const k = Math.max(0, 1 - (now - bolt.t0) / BOLT_MS);
        if (k <= 0) bolt = null;
        else {
          const col = mix(pal.accent, pal.text, 0.35);
          const c1 = `rgba(${(col[0] * 255) | 0},${(col[1] * 255) | 0},${(col[2] * 255) | 0},${k * 0.9 * (0.9 + workMode * 0.4)})`;
          const c2 = `rgba(${(col[0] * 255) | 0},${(col[1] * 255) | 0},${(col[2] * 255) | 0},${k * 0.22})`;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(bolt.pts[0].x, bolt.pts[0].y);
          for (const p of bolt.pts.slice(1)) ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = c2; ctx.lineWidth = 7 + workMode * 3; ctx.stroke();
          ctx.strokeStyle = c1; ctx.lineWidth = 2; ctx.stroke();
          // clarão no impacto
          const hit = bolt.pts[bolt.pts.length - 1];
          const fl = ctx.createRadialGradient(hit.x, hit.y, 0, hit.x, hit.y, 90);
          fl.addColorStop(0, c2); fl.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fl;
          ctx.fillRect(hit.x - 90, hit.y - 90, 180, 180);
        }
      }
    };

    // ---------- loop ----------
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return;
      last = now;
      workMode += (workTarget - workMode) * 0.06;
      frame(now);
    };
    if (!reduced) raf = requestAnimationFrame(loop);
    else frame(perfNow()); // um quadro só

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(palIv);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("axion-workmode", onWork as EventListener);
    };
  }, []);

  return <canvas ref={ref} className="wallpaper-gl" aria-hidden="true" />;
}
