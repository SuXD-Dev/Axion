/**
 * Tema do Axion em runtime: paleta → variáveis CSS na raiz.
 * Importado só por componentes de client (o bundle carrega palettes.ts, ~140 KB).
 */
import { DEFAULT_PALETTE_ID, PALETTES, type Palette, type PaletteColors } from "./palettes";
import { customToPalette, listCustom } from "./customPalettes";
import { getAutoGlassOverride, type AutoGlassOverride } from "../glass/watchdog";
import {
  DEFAULT_PREFS,
  FONT_OPTIONS,
  GLASS_OPTIONS,
  MODE_OPTIONS,
  MOTION_OPTIONS,
  STORAGE_CSS,
  STORAGE_PREFS,
  type FontId,
  type GlassPref,
  type GlassTier,
  type Mode,
  type ModePref,
  type MotionPref,
} from "./prefs";

export * from "./prefs";
export { DEFAULT_PALETTE_ID, PALETTES };
export type { Palette, PaletteColors };

const KEYS = [
  "bg", "bg2", "surface", "surface2", "border", "text", "text2", "text3",
  "primary", "onPrimary", "secondary", "accent", "success", "warning", "danger", "info",
] as const;

const cssName = (k: (typeof KEYS)[number]) => "--c-" + k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());

export function getPalette(id: string | null | undefined): Palette {
  // paletas criadas no aparelho (IA/vision ou derivadas de wallpaper) vêm primeiro
  if (typeof localStorage !== "undefined") {
    const c = listCustom().find((p) => p.id === id);
    if (c) return customToPalette(c);
  }
  return PALETTES.find((p) => p.id === id) ?? PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID)!;
}

/** `--c-bg:#…;--c-bg2:#…;…` — as variáveis da paleta num dos dois modos. */
export function cssVars(c: PaletteColors): string {
  return KEYS.map((k) => `${cssName(k)}:${c[k]}`).join(";");
}

const oneOf = <T extends string>(list: readonly { id: T }[], v: unknown, fallback: T): T =>
  list.some((o) => o.id === v) ? (v as T) : fallback;

/** Preferências salvas, validadas campo a campo (valor antigo/inválido cai no padrão). */
export function loadPrefs(): ThemePrefsLike {
  let stored: Record<string, unknown> = {};
  try {
    stored = typeof localStorage === "undefined" ? {} : JSON.parse(localStorage.getItem(STORAGE_PREFS) || "{}") || {};
  } catch {
    stored = {};
  }
  return {
    palette: PALETTES.some((p) => p.id === stored.palette) ? (stored.palette as string) : DEFAULT_PREFS.palette,
    mode: oneOf(MODE_OPTIONS, stored.mode, DEFAULT_PREFS.mode),
    font: oneOf(FONT_OPTIONS, stored.font, DEFAULT_PREFS.font),
    glass: oneOf(GLASS_OPTIONS, stored.glass, DEFAULT_PREFS.glass),
    motion: oneOf(MOTION_OPTIONS, stored.motion, DEFAULT_PREFS.motion),
  };
}

export interface ThemePrefsLike {
  palette: string;
  mode: ModePref;
  font: FontId;
  glass: GlassPref;
  motion: MotionPref;
}

/**
 * Nível de vidro real deste aparelho.
 *  · flat: sem `backdrop-filter` de verdade, ou o sistema pede menos transparência;
 *  · ultra: só onde o navegador aceita `backdrop-filter: url(#filtro)` (refração SVG) e o
 *    hardware dá conta;
 *  · high: o meio-termo — desfoque + saturação + brilho, sem refração.
 *  v0.15: aparelho modesto NÃO perde mais o desfoque. Antes, quem reportava <4 GB de
 *  RAM (muitos celulares médios — o deviceMemory é arredondado pra baixo) caía no
 *  "Plano" e o Liquid Glass ficava SEM blur. Agora modesto = "Alto" (o blur é barato na
 *  GPU; só a refração SVG sai). Plano passou a ser só quando o navegador não sabe desfocar.
 */
export function resolveGlass(pref: GlassPref, env: {
  supportsBackdrop: boolean;
  supportsSvgBackdrop: boolean;
  reduceTransparency: boolean;
  saveData: boolean;
  cores: number;
  memory: number;
  autoOverride: AutoGlassOverride | null;
}): GlassTier {
  if (pref === "flat" || env.reduceTransparency || !env.supportsBackdrop) return "flat";
  // Kurage (v1.3): o padrão é blur — desfoque simples, sem refração nem especular
  if (pref === "blur") return "blur";
  // aparelho econômico: desfoque fica, refração não
  const lowEnd = env.saveData || env.cores < 2 || (env.memory > 0 && env.memory < 2);
  if (lowEnd || pref === "high" || !env.supportsSvgBackdrop) return "high";
  if (pref === "ultra") return "ultra";
  // "auto": o vigia de frames pode ter rebaixado este aparelho (ver lib/glass/watchdog.ts)
  return env.autoOverride ?? "ultra";
}

export function glassEnv(): Parameters<typeof resolveGlass>[1] {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const mem = (nav as { deviceMemory?: number } | undefined)?.deviceMemory ?? 0;
  return {
    supportsBackdrop: typeof CSS !== "undefined" && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)")),
    supportsSvgBackdrop: typeof CSS !== "undefined" && CSS.supports("backdrop-filter", "url(#ax-glass-refract)"),
    reduceTransparency: typeof matchMedia === "function" && matchMedia("(prefers-reduced-transparency: reduce)").matches,
    saveData: Boolean((nav as { connection?: { saveData?: boolean } } | undefined)?.connection?.saveData),
    cores: nav?.hardwareConcurrency ?? 4,
    memory: mem,
    autoOverride: getAutoGlassOverride(),
  };
}

/** Grava as preferências + o snapshot usado pelo script anti-flash (os DOIS modos). */
export function persist(prefs: ThemePrefsLike, glass: GlassTier): void {
  try {
    const p = getPalette(prefs.palette);
    localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs));
    localStorage.setItem(
      STORAGE_CSS,
      JSON.stringify({
        mode: prefs.mode,
        font: prefs.font,
        glass,
        motion: prefs.motion,
        css: { dark: cssVars(p.dark), light: cssVars(p.light) },
        bg: { dark: p.dark.bg, light: p.light.bg },
      }),
    );
  } catch {
    /* armazenamento cheio/bloqueado: o tema ainda vale nesta sessão */
  }
}

/** Aplica paleta + modo + fonte + vidro + movimento no <html>. */
export function applyTheme(prefs: ThemePrefsLike, mode: Mode, glass: GlassTier): void {
  const p = getPalette(prefs.palette);
  const html = document.documentElement;
  const colors = p[mode];
  // propriedade a propriedade: preserva as --vt-* da transição circular de tema
  for (const k of KEYS) html.style.setProperty(cssName(k), colors[k]);
  html.style.setProperty("color-scheme", mode);
  html.dataset.mode = mode;
  html.dataset.font = prefs.font;
  html.dataset.glass = glass;
  html.dataset.motion = prefs.motion;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", colors.bg);
}

export const GLASS_TIERS: GlassTier[] = ["blur", "flat", "high", "ultra"];
