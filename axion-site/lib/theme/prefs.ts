/**
 * Preferências de aparência do Axion.
 * Módulo PURO (sem React, sem DOM no topo): importado pelo provider (client) e pelo
 * layout (server), que embute o script anti-flash no <head>.
 */

export type ModePref = "system" | "dark" | "light";
export type FontId =
  | "grotesk" | "geist" | "manrope" | "inter" | "sora"
  | "outfit" | "jakarta" | "dmsans" | "worksans" | "rubik"
  | "nunito" | "plex" | "archivo";
export type GlassTier = "blur" | "ultra" | "high" | "flat";
export type GlassPref = GlassTier | "auto";
export type MotionPref = "full" | "calm" | "off";

export interface ThemePrefs {
  /** id da paleta em lib/theme/palettes.ts */
  palette: string;
  mode: ModePref;
  font: FontId;
  /** Nível do vidro. `auto` escolhe pelo aparelho (hardware + preferência do sistema). */
  glass: GlassPref;
  motion: MotionPref;
}

/** Escuro + paleta Axion + Space Grotesk/Inter = exatamente o visual anterior. */
export const DEFAULT_PREFS: ThemePrefs = {
  palette: "axion",
  mode: "dark",
  font: "grotesk",
  glass: "blur",
  motion: "full",
};

export interface Option<T extends string> {
  id: T;
  name: string;
  desc: string;
}

export const MODE_OPTIONS: Option<ModePref>[] = [
  { id: "system", name: "Sistema", desc: "Segue o claro/escuro do celular" },
  { id: "dark", name: "Escuro", desc: "Melhor pra OLED e pra bater conversa de noite" },
  { id: "light", name: "Claro", desc: "Papel iluminado, sombras suaves" },
];

export const FONT_OPTIONS: Option<FontId>[] = [
  { id: "grotesk", name: "Space Grotesk + Inter", desc: "Título geométrico, corpo neutro — o padrão do Axion" },
  { id: "geist", name: "Geist", desc: "Técnica e enxuta, uma família só (display e corpo)" },
  { id: "manrope", name: "Manrope", desc: "Humanista e arredondada, muito legível em tela pequena" },
  { id: "inter", name: "Inter", desc: "Só Inter — o padrão das interfaces modernas" },
  { id: "sora", name: "Sora", desc: "Display com personalidade — tech moderna e cantos decididos" },
  { id: "outfit", name: "Outfit", desc: "Geométrica e leve, títulos que respiram" },
  { id: "jakarta", name: "Plus Jakarta Sans", desc: "O passe do Pixel: humanista tech e muito limpa" },
  { id: "dmsans", name: "DM Sans", desc: "Neutra e quente, boa pra ler bastante" },
  { id: "worksans", name: "Work Sans", desc: "Feita pra tela: corpo honesto sem firula" },
  { id: "rubik", name: "Rubik", desc: "Cantos arredondados e amigável, cara de app" },
  { id: "nunito", name: "Nunito", desc: "A mais redondinha — pros JSON e pros olhos" },
  { id: "plex", name: "IBM Plex Sans", desc: "Corporativa técnica, sobra em dashboards" },
  { id: "archivo", name: "Archivo", desc: "Grotesca de jornal, peso pesado nos títulos" },
];

export const GLASS_OPTIONS: Option<GlassPref>[] = [
  { id: "blur", name: "Blur", desc: "Desfoque simples e sólido — o padrão Kurage: vidro direto, sem refração" },
  { id: "auto", name: "Automático", desc: "O Axion mede o aparelho e escolhe o nível" },
  { id: "ultra", name: "Ultra", desc: "Refração de verdade nas bordas + brilho que segue o dedo" },
  { id: "high", name: "Alto", desc: "Desfoque, saturação e brilho, sem refração" },
  { id: "flat", name: "Plano", desc: "Sem vidro — o mais leve e o mais econômico" },
];

export const MOTION_OPTIONS: Option<MotionPref>[] = [
  { id: "full", name: "Completo", desc: "Molas, morphing, parallax e transição de tema" },
  { id: "calm", name: "Calmo", desc: "Só o essencial: entrada de mensagens e folhas" },
  { id: "off", name: "Desligado", desc: "Nada se move além do estritamente necessário" },
];

export const STORAGE_PREFS = "ax_theme";
export const STORAGE_CSS = "ax_theme_css";

export type Mode = "dark" | "light";

export function resolveMode(mode: ModePref, systemPrefersLight: boolean): Mode {
  if (mode === "system") return systemPrefersLight ? "light" : "dark";
  return mode;
}

/**
 * Script anti-flash,inline no <head>: aplica as variáveis da última paleta escolhida
 * ANTES da primeira pintura. Sem isso a página abriria no tema padrão e "pularia"
 * para o escolhido quando o React hidratasse.
 */
export const NO_FLASH_JS = `(function(){try{var t=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_CSS,
)})||"null");if(!t||!t.css)return;var h=document.documentElement;var m=t.mode==="light"?"light":t.mode==="dark"?"dark":(window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");if(!t.css[m])return;h.setAttribute("style",t.css[m]);h.setAttribute("data-mode",m);h.setAttribute("data-font",t.font||"grotesk");h.setAttribute("data-glass",t.glass||"high");h.setAttribute("data-motion",t.motion||"full");var a=document.querySelector('meta[name="theme-color"]');if(a&&t.bg)a.setAttribute("content",t.bg[m])}catch(e){}})()`;
