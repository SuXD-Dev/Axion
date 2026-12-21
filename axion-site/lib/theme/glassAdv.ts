"use client";
/**
 * AxionAI v1.0 — vidro NA MÃO (v0.16): quem usa ajusta o Liquid Glass como quiser,
 * direto nos Ajustes → Aparência → vidro. Desfoque, refração (força da lente), Depth
 * (a faixa que dobra o fundo), highlight (luz que segue o dedo), dispersão cromática
 * (split RGB nas bordas — técnica da samasante/liquid-glass), saturação e luminosidade.
 * Desligado = automático por aparelho (tiers flat/high/ultra, como sempre).
 */
import { queueCloudPush } from "@/lib/sync/cloud";

export const GLASS_ADV_KEY = "ax_glass_adv";
export const GLASS_ADV_EVENT = "ax-glassadv-change";

export interface GlassAdv {
  /** false = automático por tier (o padrão); true = os valores abaixo mandam */
  manual: boolean;
  /** desfoque em px (0 = sem blur) */
  blur: number;
  /** multiplicador da refração (0 = sem, 1 = padrão, 2 = lente forte) */
  refract: number;
  /** a faixa "lente" que dobra o fundo nas bordas */
  depth: boolean;
  /** força do highlight/especular (1 = padrão) */
  rim: number;
  /** dispersão cromática (0 = off; 0.3 = split RGB visível nas bordas) */
  disp: number;
  /** saturação do fundo atrás do vidro */
  sat: number;
  /** luminosidade do fundo atrás do vidro */
  bright: number;
  /** v1.1 — preset do vidro (custom = os sliders mandam) */
  preset: "custom" | "clear" | "frosted" | "tinted" | "chromatic";
  /** v1.1 — cor do tint (hex) — vazio = tint da paleta */
  tint: string;
  /** v1.1 — ruído/grão (0 = off; 0.35 = visível) */
  noise: number;
}

export const GLASS_ADV_DEFAULT: GlassAdv = {
  manual: false,
  blur: 20,
  refract: 1,
  depth: true,
  rim: 1,
  disp: 0,
  sat: 1.5,
  bright: 1.04,
  preset: "custom",
  tint: "",
  noise: 0.12,
};

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

let cached: GlassAdv | null = null;

export function loadGlassAdv(): GlassAdv {
  if (cached) return cached;
  let a: GlassAdv = { ...GLASS_ADV_DEFAULT };
  try {
    const j = JSON.parse(localStorage.getItem(GLASS_ADV_KEY) || "{}") as Record<string, unknown>;
    a = {
      manual: j.manual === true,
      blur: num(j.blur, 0, 40, GLASS_ADV_DEFAULT.blur),
      refract: num(j.refract, 0, 2, GLASS_ADV_DEFAULT.refract),
      depth: j.depth !== false,
      rim: num(j.rim, 0.4, 2, GLASS_ADV_DEFAULT.rim),
      disp: num(j.disp, 0, 1, GLASS_ADV_DEFAULT.disp),
      sat: num(j.sat, 0.5, 2, GLASS_ADV_DEFAULT.sat),
      bright: num(j.bright, 0.8, 1.3, GLASS_ADV_DEFAULT.bright),
      preset: j.preset === "clear" || j.preset === "frosted" || j.preset === "tinted" || j.preset === "chromatic" ? j.preset : "custom",
      tint: typeof j.tint === "string" && /^#[0-9a-f]{6}$/i.test(j.tint) ? j.tint : "",
      noise: num(j.noise, 0, 1, GLASS_ADV_DEFAULT.noise),
    };
  } catch {
    /* storage bloqueado: automático */
  }
  cached = a;
  return a;
}

export function saveGlassAdv(a: GlassAdv): void {
  cached = a;
  try {
    localStorage.setItem(GLASS_ADV_KEY, JSON.stringify(a));
    window.dispatchEvent(new Event(GLASS_ADV_EVENT));
    queueCloudPush();
  } catch {
    /* idem */
  }
}

/** põe os valores no <html> como variáveis CSS (o vidro inteiro lê daí) */
export function applyGlassAdv(): void {
  if (typeof document === "undefined") return;
  const a = loadGlassAdv();
  const root = document.documentElement;
  if (!a.manual) {
    for (const v of ["--glass-blur-man", "--glass-sat", "--glass-bright", "--rim-mult", "--ax-refract", "--ax-depth", "--ax-disp", "--glass-noise", "--glass-tint-man"])
      root.style.removeProperty(v);
    return;
  }
  root.style.setProperty("--glass-blur-man", `${Math.round(a.blur)}px`);
  root.style.setProperty("--glass-sat", String(a.sat));
  root.style.setProperty("--glass-bright", String(a.bright));
  root.style.setProperty("--rim-mult", String(a.rim));
  root.style.setProperty("--ax-refract", String(a.refract));
  root.style.setProperty("--ax-depth", a.depth ? "1" : "0");
  root.style.setProperty("--ax-disp", String(a.disp));
  root.style.setProperty("--glass-noise", String(a.noise));
  if (a.tint) root.style.setProperty("--glass-tint-man", a.tint + "26");
  else root.style.removeProperty("--glass-tint-man");
}
