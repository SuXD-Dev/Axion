"use client";
/**
 * Cursor custom (AxionAI V1.0) — o ponteiro entra no rol das preferências:
 *  · mode "system": o cursor do sistema (o padrão — nada é injetado);
 *  · mode "preset": um dos cursores desenhados aqui (SVG data-uri, azul Axion + vidro);
 *  · mode "file": um arquivo enviado pro servidor (/api/cursor → /cursors/<arquivo>,
 *    servido com ?key= porque CSS não manda header).
 * A regra CSS vive num <style id="ax-cursor"> no <head>: botões, links e o html inteiro
 * ganham o cursor novo, mas input/textarea preservam o I-beam de digitação.
 * Persistido em "ax_cursor" (leitura rápida no mount = anti-flash do ponteiro) e dentro
 * do blob de sincronização (lib/sync/cloud.ts).
 */
import { getToken } from "@/lib/api";
import { queueCloudPush } from "@/lib/sync/cloud";

export const CURSOR_KEY = "ax_cursor";
export const CURSOR_EVENT = "ax-cursor-change";
export const CURSOR_STYLE_ID = "ax-cursor";

export interface CursorPrefs {
  mode: "system" | "preset" | "file";
  preset?: string;
  fileId?: string;
  fileUrl?: string;
  fileName?: string;
  hotspotX?: number;
  hotspotY?: number;
  /** multiplicador do tamanho base (32px) — 0.5 a 3 */
  scale?: number;
}

export const DEFAULT_CURSOR: CursorPrefs = { mode: "system" };

/** arquivo enviado pro servidor (GET /api/cursors) */
export interface CursorItem {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  ts: number;
  url: string;
}

export interface CursorPreset {
  id: string;
  name: string;
  desc: string;
  /** SVG base 32×32 (width/height entram no atributo e o css() reescreve pra escalar) */
  svg: string;
  hotspotX: number;
  hotspotY: number;
  /** valor do cursor CSS pronto: url("data:image/svg+xml,…") x y, auto */
  css: (hotspot: { x: number; y: number }, scale: number) => string;
}

const SIZE = 32;

/** monta a data-uri com o tamanho escalado e o ponto quente multiplicado junto */
function cursorCss(svg: string, hotspot: { x: number; y: number }, scale: number): string {
  const s = Math.min(3, Math.max(0.5, Number.isFinite(scale) && scale > 0 ? scale : 1));
  const size = Math.round(SIZE * s);
  const body = svg.replace(`width="${SIZE}" height="${SIZE}"`, `width="${size}" height="${size}"`);
  const x = Math.round(Math.min(size, Math.max(0, hotspot.x)) * s);
  const y = Math.round(Math.min(size, Math.max(0, hotspot.y)) * s);
  return `url("data:image/svg+xml,${encodeURIComponent(body)}") ${x} ${y}, auto`;
}

const halo = `<circle cx="16" cy="16" r="15" fill="rgba(255,255,255,.07)" stroke="rgba(191,224,255,.22)" stroke-width="1"/>`;

export const CURSOR_PRESETS: CursorPreset[] = [
  {
    id: "atom",
    name: "Átomo",
    desc: "núcleo brilhante com as três órbitas do Axion",
    hotspotX: 16,
    hotspotY: 16,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${halo}<g fill="none" stroke="#4da3ff" stroke-width="1.5" opacity=".9"><ellipse cx="16" cy="16" rx="13" ry="5.5"/><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(60 16 16)"/><ellipse cx="16" cy="16" rx="13" ry="5.5" transform="rotate(120 16 16)"/></g><circle cx="16" cy="16" r="3.2" fill="#4da3ff"/><circle cx="16" cy="16" r="1.5" fill="#eaf1ff"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[0].svg, h, s),
  },
  {
    id: "dot-neon",
    name: "Dot Neon",
    desc: "bola neon com anéis de brilho",
    hotspotX: 16,
    hotspotY: 16,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${halo}<circle cx="16" cy="16" r="12" fill="rgba(77,163,255,.16)"/><circle cx="16" cy="16" r="8" fill="rgba(77,163,255,.3)"/><circle cx="16" cy="16" r="4.6" fill="#4da3ff"/><circle cx="16" cy="16" r="1.7" fill="#eaf1ff"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[1].svg, h, s),
  },
  {
    id: "arrow-glass",
    name: "Seta Vidro",
    desc: "a seta clássica com cara de vidro azul",
    hotspotX: 5,
    hotspotY: 3,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M5 3 L5 26 L11.5 20.5 L15.5 28.5 L19.5 26.5 L15.8 19 L23 19 Z" fill="rgba(234,241,255,.82)" stroke="#4da3ff" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[2].svg, h, s),
  },
  {
    id: "crosshair",
    name: "Mira",
    desc: "mira fina de precisão, com anel de vidro",
    hotspotX: 16,
    hotspotY: 16,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${halo}<g stroke="#4da3ff" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M16 3 V12 M16 20 V29 M3 16 H12 M20 16 H29"/></g><circle cx="16" cy="16" r="7.5" fill="none" stroke="rgba(191,224,255,.55)" stroke-width="1.2"/><circle cx="16" cy="16" r="1.6" fill="#bfe0ff"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[3].svg, h, s),
  },
  {
    id: "spark",
    name: "Faísca",
    desc: "faísca de quatro pontas, brilho Axion",
    hotspotX: 16,
    hotspotY: 16,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${halo}<path d="M16 2 C17.4 10 19 12.6 27 16 C19 19.4 17.4 22 16 30 C14.6 22 13 19.4 5 16 C13 12.6 14.6 10 16 2 Z" fill="#4da3ff" stroke="rgba(234,241,255,.7)" stroke-width="1"/><circle cx="16" cy="16" r="1.6" fill="#eaf1ff"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[4].svg, h, s),
  },
  {
    id: "orbit",
    name: "Órbita",
    desc: "anel inclinado orbitando um ponto azul",
    hotspotX: 16,
    hotspotY: 16,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${halo}<ellipse cx="16" cy="16" rx="13" ry="6" fill="none" stroke="rgba(191,224,255,.6)" stroke-width="1.4" transform="rotate(-20 16 16)"/><circle cx="16" cy="16" r="4.2" fill="#4da3ff"/><circle cx="26.6" cy="11.2" r="2.2" fill="#bfe0ff"/><circle cx="16" cy="16" r="1.4" fill="#eaf1ff"/></svg>`,
    css: (h, s) => cursorCss(CURSOR_PRESETS[5].svg, h, s),
  },
];

export function presetById(id: string | undefined): CursorPreset | null {
  if (!id) return null;
  return CURSOR_PRESETS.find((p) => p.id === id) ?? null;
}

const clampHot = (v: unknown, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(64, Math.max(0, Math.round(v))) : d;
const clampScale = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(3, Math.max(0.5, v)) : 1;

/** valor do cursor pra uma prefs qualquer (o applier e o /term usam a mesma regra) */
export function cursorCssFor(p: CursorPrefs, key?: string): string | null {
  if (p.mode === "preset") {
    const pr = presetById(p.preset);
    if (!pr) return null;
    return pr.css({ x: clampHot(p.hotspotX, pr.hotspotX), y: clampHot(p.hotspotY, pr.hotspotY) }, clampScale(p.scale));
  }
  if (p.mode === "file" && p.fileUrl) {
    const s = clampScale(p.scale);
    const url = key === undefined ? p.fileUrl : `${p.fileUrl}?key=${encodeURIComponent(key)}`;
    return `url("${url}") ${clampHot(p.hotspotX, 16) * s} ${clampHot(p.hotspotY, 16) * s}, auto`;
  }
  return null;
}

/** escreve (ou remove, no modo system) a regra global <style id="ax-cursor"> */
export function applyCursor(p: CursorPrefs): void {
  if (typeof document === "undefined") return;
  let style = document.getElementById(CURSOR_STYLE_ID) as HTMLStyleElement | null;
  const css = cursorCssFor(p, getToken());
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement("style");
    style.id = CURSOR_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent =
    `html, button, a, [role="button"], label, select { cursor: ${css} !important; }` +
    `input, textarea, [contenteditable="true"], [contenteditable=""] { cursor: text !important; }`;
}

// ---- armazenamento local (anti-flash: o mount lê direto daqui) ----

let cached: CursorPrefs | null = null;

export function loadCursor(): CursorPrefs {
  if (cached) return cached;
  let p: CursorPrefs = { ...DEFAULT_CURSOR };
  try {
    const j = JSON.parse(localStorage.getItem(CURSOR_KEY) || "{}") as Record<string, unknown>;
    const mode = j.mode === "preset" || j.mode === "file" ? j.mode : "system";
    const numOrUndef = (v: unknown, lo: number, hi: number) =>
      typeof v === "number" && Number.isFinite(v) ? (Math.min(hi, Math.max(lo, Math.round(v))) as number) : undefined;
    p = {
      mode,
      preset: typeof j.preset === "string" ? j.preset : undefined,
      fileId: typeof j.fileId === "string" ? j.fileId : undefined,
      fileUrl: typeof j.fileUrl === "string" ? j.fileUrl : undefined,
      fileName: typeof j.fileName === "string" ? j.fileName : undefined,
      hotspotX: numOrUndef(j.hotspotX, 0, 64),
      hotspotY: numOrUndef(j.hotspotY, 0, 64),
      scale: clampScale(j.scale),
    };
  } catch {
    /* armazenamento bloqueado: cursor do sistema */
  }
  cached = p;
  return p;
}

export function saveCursor(p: CursorPrefs): void {
  cached = p;
  try {
    localStorage.setItem(CURSOR_KEY, JSON.stringify(p));
  } catch {
    /* storage cheio/bloqueado: vale nesta sessão */
  }
  applyCursor(p);
  window.dispatchEvent(new Event(CURSOR_EVENT));
  queueCloudPush();
}

/** outra aba mudou o cursor por fora — próximo snapshot relê */
export function invalidateCursor(): void {
  cached = null;
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === CURSOR_KEY || e.key === null) {
      cached = null;
      applyCursor(loadCursor());
    }
  });
}
