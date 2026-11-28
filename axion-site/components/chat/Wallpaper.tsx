"use client";
/**
 * Wallpaper do Axion — duas fontes (v0.15):
 *  · SHADER VIVO (padrão): WebGL atrás do vidro — é o conteúdo em movimento que faz o
 *    Liquid Glass aparecer (refração de vidro parado é só blur);
 *  · FOTO: PNG/JPEG escolhido no aparelho (fica no navegador, redimensionada) ou enviada
 *    pra nuvem pessoal do Axion (~/Axion/wallpapers, servida pelo axiond com ?key=).
 *    Com foto ativa o WebGL desliga (economia: a foto já é conteúdo de verdade).
 */
import { useSyncExternalStore } from "react";
import { getToken } from "@/lib/api";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { loadWallpaper, WALLPAPER_EVENT, type WallCloudPhoto, type WallLocalPhoto, type WallpaperChoice } from "@/lib/theme/wallpaper";
import { WallpaperGL } from "./WallpaperGL";

const subscribe = (cb: () => void) => {
  window.addEventListener(WALLPAPER_EVENT, cb);
  return () => window.removeEventListener(WALLPAPER_EVENT, cb);
};
const snapshot = (): WallpaperChoice => loadWallpaper();
const serverSnapshot = (): WallpaperChoice => ({ kind: "shader" });

export function useWallpaperChoice(): WallpaperChoice {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

function PhotoLayer({ wall }: { wall: WallLocalPhoto | WallCloudPhoto }) {
  const src = wall.src === "local" ? wall.dataUrl : `${wall.path}?key=${encodeURIComponent(getToken())}`;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="wallpaper-photo" draggable={false} />
      <div className="wallpaper-veil" />
    </>
  );
}

export function Wallpaper() {
  const { glass, prefs } = useTheme();
  const wall = useWallpaperChoice();
  const alive = (glass === "high" || glass === "ultra") && prefs.motion !== "off";
  return (
    <>
      <div className="cold-bg" aria-hidden="true">
        <div className="aurora a1" />
        <div className="aurora a2" />
        <div className="aurora a3" />
        <div className="grid" />
      </div>
      {wall.kind === "shader" ? alive && <WallpaperGL /> : <PhotoLayer wall={wall} />}
    </>
  );
}
