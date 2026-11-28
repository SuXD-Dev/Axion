"use client";
/**
 * Paletas criadas no aparelho — inclusive as que o modelo de visão (Gemini) extrai de um
 * wallpaper. Ficam no localStorage; as 337 fixas seguem em lib/theme/palettes.ts (gerado).
 * A paleta da IA chega com 6 cores dominantes [fundo, fundo 2, destaque 1, destaque 2,
 * texto claro, texto suave] — as demais posições derivam dessas por mistura.
 */
import type { Palette, PaletteColors } from "./palettes";
import { queueCloudPush } from "@/lib/sync/cloud";

const KEY = "ax_palettes_custom";
export const CUSTOM_PALETTES_EVENT = "ax-custom-palettes";

export interface CustomPalette {
  id: string;
  name: string;
  dark: PaletteColors;
  light: PaletteColors;
  /** true = extraída por modelo de visão a partir de uma imagem */
  ai?: boolean;
}

/** cores semânticas — as 337 paletas fixas usam exatamente estas em todos os esquemas */
const SEMANTIC = { success: "#66da85", warning: "#ffc25b", danger: "#ff7777", info: "#69caff" };

const hex6 = (h: unknown): string | null => {
  if (typeof h !== "string") return null;
  const m = /^#?([0-9a-fA-F]{6})$/.exec(h.trim());
  return m ? "#" + m[1].toLowerCase() : null;
};

function mix(a: string, y: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const py = parseInt(y.slice(1), 16);
  const ch = (x: number, w: number) => Math.round(x + (w - x) * t);
  const rr = ch((pa >> 16) & 255, (py >> 16) & 255);
  const gg = ch((pa >> 8) & 255, (py >> 8) & 255);
  const bb = ch(pa & 255, py & 255);
  return "#" + [rr, gg, bb].map((v) => v.toString(16).padStart(2, "0")).join("");
}
const darken = (c: string, t: number) => mix(c, "#000000", t);
const lighten = (c: string, t: number) => mix(c, "#ffffff", t);

/** converte as 6 cores da IA numa paleta completa (escuro + claro) */
export function paletteFromAI(name: string, cores: (string | null)[]): CustomPalette | null {
  const c = cores.map(hex6);
  if (c.filter(Boolean).length < 4) return null;
  const g = (i: number, fb: string) => c[i] ?? fb;
  const bg = g(0, "#0a0d14");
  const bg2 = g(1, darken(bg, 0.4));
  const p1 = g(2, "#4da3ff");
  const p2 = g(3, "#b48fff");
  const text = g(4, "#eaf1ff");
  const text2 = g(5, "#8fa3cf");
  const dark: PaletteColors = {
    bg,
    bg2: darken(bg2, 0.35),
    surface: mix(bg, bg2, 0.35),
    surface2: lighten(mix(bg, bg2, 0.5), 0.05),
    border: lighten(bg, 0.16),
    text,
    text2,
    text3: mix(text2, bg, 0.35),
    primary: p1,
    onPrimary: darken(p1, 0.72),
    secondary: p2,
    accent: lighten(p2, 0.12),
    ...SEMANTIC,
  };
  const lt = darken(bg, 0.85);
  const light: PaletteColors = {
    bg: mix("#ffffff", lt, 0.05),
    bg2: mix("#ffffff", lt, 0.11),
    surface: mix("#ffffff", lt, 0.02),
    surface2: mix("#ffffff", lt, 0.08),
    border: mix("#ffffff", lt, 0.19),
    text: lt,
    text2: mix(lt, "#555e6b", 0.45),
    text3: mix(lt, "#6b727d", 0.65),
    primary: darken(p1, 0.22),
    onPrimary: "#ffffff",
    secondary: darken(p2, 0.24),
    accent: darken(p2, 0.1),
    ...SEMANTIC,
  };
  return {
    id: "ia-" + Math.random().toString(36).slice(2, 8),
    name: name.trim().slice(0, 28) || "Paleta IA",
    dark,
    light,
    ai: true,
  };
}

export function listCustom(): CustomPalette[] {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(j) ? j.filter((p) => p && p.id && p.dark && p.light) : [];
  } catch {
    return [];
  }
}

export function addCustom(p: CustomPalette): CustomPalette[] {
  const out = [p, ...listCustom()].slice(0, 12);   // teto de 12: nada de localStorage cheio
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
    window.dispatchEvent(new Event(CUSTOM_PALETTES_EVENT));
    queueCloudPush();
  } catch {
    /* armazenamento cheio/bloqueado: vale nesta sessão */
  }
  return out;
}

export function removeCustom(id: string): CustomPalette[] {
  const out = listCustom().filter((p) => p.id !== id);
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
    window.dispatchEvent(new Event(CUSTOM_PALETTES_EVENT));
    queueCloudPush();
  } catch {
    /* idem */
  }
  return out;
}

export function customToPalette(p: CustomPalette): Palette {
  return { id: p.id, name: p.name, family: "Assinatura", source: 0, credit: p.ai ? "paleta por visão (IA)" : "criação sua", dark: p.dark, light: p.light };
}
