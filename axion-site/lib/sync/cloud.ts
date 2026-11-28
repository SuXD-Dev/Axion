"use client";
/**
 * Sincronização entre dispositivos (AxionAI V1.0) — o que se configura num aparelho
 * (wallpaper, paleta, cursor, modos, identidade…) aparece nos outros que logarem na
 * mesma conta. O axiond guarda um blob de prefs por usuário:
 *   GET /api/prefs           → { user, prefs }        (auth Bearer)
 *   PUT /api/prefs { prefs } → { ok: true }           (teto de 512 KB no servidor)
 * Regras:
 *  · cada pedaço mora na MESMA chave de localStorage que a feature já usa — aplicar é
 *    escrever lá e recarregar a página (o boot normal relê tudo, inclusive o anti-flash);
 *  · só aplica blob MAIS NOVO que o último visto (ax_cloud_ts), pra nunca reverter um
 *    edit local que acabou de ser feito;
 *  · push com debounce de 800ms e tudo silencioso: servidor velho (404), sem auth ou
 *    offline simplesmente não sincroniza — o modo local segue funcionando.
 * Nota: o preset LOL-Mode é estado do SERVIDOR (roteamento de provedores), não tem
 * chave de localStorage — não entra no blob.
 */
import { api, getToken } from "@/lib/api";

/** chaves de localStorage que viajam no blob (mesmas chaves das features) */
const LS_KEYS = {
  theme: "ax_theme",
  themeCss: "ax_theme_css",
  cursor: "ax_cursor",
  gen: "ax_gen",
  persona: "ax_persona",
  wallpaper: "ax_wallpaper",
  glassAdv: "ax_glass_adv",
  palettes: "ax_palettes_custom",
} as const;

const TS_KEY = "ax_cloud_ts";
const PUSH_DELAY = 800;

export interface CloudPrefs {
  v: number;
  updatedAt: number;
  theme?: unknown;
  themeCss?: unknown;
  cursor?: unknown;
  gen?: unknown;
  persona?: unknown;
  wallpaper?: unknown;
  lol?: unknown;
  glassAdv?: unknown;
  palettes?: unknown;
}

function readLS(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeLS(key: string, v: unknown): void {
  if (v === null || v === undefined) return;
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage cheio (wallpaper grande?) — esse pedaço fica local */
  }
}

export function lastCloudTs(): number {
  try {
    return Number(localStorage.getItem(TS_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

/** snapshot atual de tudo que sincroniza (mandado pro servidor no push) */
export function collectCloudPrefs(): CloudPrefs {
  return {
    v: 1,
    updatedAt: Date.now(),
    theme: readLS(LS_KEYS.theme),
    themeCss: readLS(LS_KEYS.themeCss),
    cursor: readLS(LS_KEYS.cursor),
    gen: readLS(LS_KEYS.gen),
    persona: readLS(LS_KEYS.persona),
    wallpaper: readLS(LS_KEYS.wallpaper),
    glassAdv: readLS(LS_KEYS.glassAdv),
    palettes: readLS(LS_KEYS.palettes),
  };
}

/**
 * Escreve o blob de volta no localStorage de cada feature.
 * Retorna true só se algo foi escrito (blob mais novo que o local) — quem chama
 * decide recarregar a página.
 */
export function applyCloudPrefs(p: CloudPrefs | null | undefined): boolean {
  if (!p || typeof p.updatedAt !== "number" || !Number.isFinite(p.updatedAt)) return false;
  if (p.updatedAt <= lastCloudTs()) return false;
  writeLS(LS_KEYS.theme, p.theme);
  writeLS(LS_KEYS.themeCss, p.themeCss);
  writeLS(LS_KEYS.cursor, p.cursor);
  writeLS(LS_KEYS.gen, p.gen);
  writeLS(LS_KEYS.persona, p.persona);
  writeLS(LS_KEYS.wallpaper, p.wallpaper);
  writeLS(LS_KEYS.glassAdv, p.glassAdv);
  writeLS(LS_KEYS.palettes, p.palettes);
  try {
    localStorage.setItem(TS_KEY, String(p.updatedAt));
  } catch {
    /* sem ts, o próximo pull pode reaplicar — inofensivo */
  }
  return true;
}

let pushTimer = 0;
let pushing = false;

/** PUT silencioso do snapshot atual (só roda com token; erro = ignora) */
export async function pushCloud(): Promise<void> {
  if (typeof window === "undefined" || !getToken()) return;
  if (pushing) return;
  pushing = true;
  const snapshot = collectCloudPrefs();
  try {
    await api("/api/prefs", { method: "PUT", body: JSON.stringify({ prefs: snapshot }) });
    try {
      localStorage.setItem(TS_KEY, String(snapshot.updatedAt));
    } catch {
      /* idem */
    }
  } catch {
    /* auth_required / servidor velho / offline: modo local segue sem sync */
  } finally {
    pushing = false;
  }
}

/** debounce de 800ms: rajada de sliders vira um PUT só */
export function queueCloudPush(): void {
  if (typeof window === "undefined" || !getToken()) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    void pushCloud();
  }, PUSH_DELAY);
}

/** puxa o blob da conta; se for mais novo que o local, aplica e recarrega a página */
export async function pullCloud(): Promise<void> {
  if (typeof window === "undefined" || !getToken()) return;
  try {
    const j = await api<{ user?: string; prefs?: CloudPrefs }>("/api/prefs");
    if (j?.prefs && applyCloudPrefs(j.prefs)) window.location.reload();
  } catch {
    /* silencioso: servidor velho, sem auth, offline */
  }
}
