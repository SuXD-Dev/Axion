"use client";
/**
 * Plano de fundo do Axion (v0.15): o "shader vivo" padrão ou UMA foto — PNG/JPEG escolhido
 * no aparelho (fica no localStorage, redimensionada) ou enviada pra nuvem pessoal do Axion
 * (~/Axion/wallpapers no servidor, servida pelo axiond com ?key=). A escolha é global no
 * navegador; os eventos avisam o componente <Wallpaper> sem re-render do React todo.
 */
import { queueCloudPush } from "@/lib/sync/cloud";

export const WALLPAPER_KEY = "ax_wallpaper";
export const WALLPAPER_EVENT = "ax-wallpaper-change";

export interface WallShader {
  kind: "shader";
}
export interface WallLocalPhoto {
  kind: "photo";
  src: "local";
  name: string;
  /** data URL da foto já redimensionada (máx ~1440px, jpeg 0.82) */
  dataUrl: string;
}
export interface WallCloudPhoto {
  kind: "photo";
  src: "cloud";
  id: string;
  name: string;
  /** caminho no servidor, SEM token — o componente anexa ?key= */
  path: string;
}
export type WallpaperChoice = WallShader | WallLocalPhoto | WallCloudPhoto;

export const SHADER_CHOICE: WallpaperChoice = { kind: "shader" };

/** cache do snapshot: useSyncExternalStore compara com Object.is — objeto novo a cada
 *  leitura = loop infinito de render (#185). Invalidado no save e no storage externo */
let cached: WallpaperChoice | null = null;

export function loadWallpaper(): WallpaperChoice {
  if (cached) return cached;
  let parsed: WallpaperChoice = SHADER_CHOICE;
  try {
    const j = JSON.parse(localStorage.getItem(WALLPAPER_KEY) || "null") as WallpaperChoice | null;
    if (j && (j.kind === "shader" || (j.kind === "photo" && ((j as WallLocalPhoto).dataUrl || (j as WallCloudPhoto).path)))) parsed = j;
  } catch {
    /* armazenamento bloqueado: fica no shader */
  }
  cached = parsed;
  return cached;
}

export function saveWallpaper(w: WallpaperChoice): void {
  cached = w;
  try {
    localStorage.setItem(WALLPAPER_KEY, JSON.stringify(w));
    window.dispatchEvent(new Event(WALLPAPER_EVENT));
    queueCloudPush();
  } catch {
    // storage cheio (foto grande?) — tenta sem a dataUrl antiga
    try {
      localStorage.removeItem(WALLPAPER_KEY);
    } catch {
      /* nada a fazer */
    }
  }
}

/** outra aba/storage mudou por fora — próximo snapshot relê */
export function invalidateWallpaper(): void {
  cached = null;
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === WALLPAPER_KEY || e.key === null) cached = null;
  });
}

/** diminui a foto pra caber folgado no localStorage (~≤380KB) e devolve um data URL */
export function shrinkImage(file: File, maxSide = 1440, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d");
      if (!ctx) return reject(new Error("canvas indisponível"));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(cv.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("não consegui ler a imagem"));
    };
    img.src = url;
  });
}
