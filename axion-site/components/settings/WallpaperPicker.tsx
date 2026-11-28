"use client";
/**
 * Plano de fundo (v0.15) — escolhe entre o shader vivo padrão e UMA foto:
 *  · "do aparelho": PNG/JPEG da galeria, redimensionado e guardado no navegador;
 *  · "da nuvem": a mesma foto (ou outra) enviada pro servidor do Axion
 *    (~/Axion/wallpapers) — fica disponível pra qualquer tela logada, do celular ao PC;
 *  · "paleta por IA": o modelo de visão (Gemini, no preset LOL) lê a foto e devolve 6
 *    cores que viram uma paleta nova na aba de paletas.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiUpload, getToken } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { addCustom, paletteFromAI } from "@/lib/theme/customPalettes";
import { useTheme, type Origin } from "@/lib/theme/ThemeProvider";
import {
  loadWallpaper,
  saveWallpaper,
  shrinkImage,
  SHADER_CHOICE,
  type WallpaperChoice,
} from "@/lib/theme/wallpaper";
import { useWallpaperChoice } from "@/components/chat/Wallpaper";

interface CloudItem {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  ts: number;
  url: string;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} kB`);

export function WallpaperPicker({
  onError,
  onToast,
}: {
  onError: (m: string) => void;
  onToast: (m: string) => void;
}) {
  const { setPrefs } = useTheme();
  const wall = useWallpaperChoice();
  const [cloud, setCloud] = useState<CloudItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const localRef = useRef<HTMLInputElement>(null);
  const cloudRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const j = await api<{ items: CloudItem[] }>("/api/wallpapers");
      setCloud(j.items);
    } catch (e) {
      setCloud(null);
      onError(errText(e));
    }
  }, [onError]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // confirmação de exclusão some sozinha (o padrão das folhas do Axion)
  useEffect(() => {
    if (!delId) return;
    const t = window.setTimeout(() => setDelId(null), 6000);
    return () => clearTimeout(t);
  }, [delId]);

  const pickLocal = useCallback(
    async (f: File | undefined) => {
      if (!f) return;
      setBusy("local");
      try {
        const dataUrl = await shrinkImage(f);
        saveWallpaper({ kind: "photo", src: "local", name: f.name, dataUrl });
        onToast("foto do aparelho aplicada ✓");
      } catch (e) {
        onError(errText(e));
      } finally {
        setBusy(null);
      }
    },
    [onError, onToast],
  );

  const uploadCloud = useCallback(
    async (f: File | undefined) => {
      if (!f) return;
      setBusy("upload");
      try {
        // manda a versão já redimensionada (jpeg ~300KB) — sobe rápido até em 4G
        const blob = await (await fetch(await shrinkImage(f))).blob();
        const j = await apiUpload<{ id: string; name: string; url: string }>("/api/wallpaper", blob, f.name);
        await refresh();
        saveWallpaper({ kind: "photo", src: "cloud", id: j.id, name: j.name || f.name, path: j.url });
        onToast("foto na nuvem do Axion ✓");
      } catch (e) {
        onError(errText(e));
      } finally {
        setBusy(null);
      }
    },
    [refresh, onError, onToast],
  );

  const pickCloud = (it: CloudItem) => saveWallpaper({ kind: "photo", src: "cloud", id: it.id, name: it.name, path: it.url });

  const removeCloud = async (id: string) => {
    setBusy("del:" + id);
    try {
      await api("/api/wallpaper?id=" + encodeURIComponent(id), { method: "DELETE" });
      const cur = loadWallpaper();
      if (cur.kind === "photo" && cur.src === "cloud" && cur.id === id) saveWallpaper(SHADER_CHOICE);
      await refresh();
      onToast("wallpaper apagado");
    } catch (e) {
      onError(errText(e));
    } finally {
      setBusy(null);
      setDelId(null);
    }
  };

  /** o modelo de visão (roteamento "vision"; no preset LOL: Gemini) lê a foto ativa */
  const paletteByAI = useCallback(
    async (e: Origin) => {
      const cur: WallpaperChoice = loadWallpaper();
      if (cur.kind !== "photo") return onToast("aplique uma foto primeiro");
      setBusy("ai");
      try {
        const body =
          cur.src === "local"
            ? { data_url: cur.dataUrl }
            : { wallpaper_id: cur.id };
        const j = await api<{ ok: boolean; nome: string; cores: string[]; model: string }>(
          "/api/vision/palette",
          { method: "POST", body: JSON.stringify(body) },
        );
        const pal = paletteFromAI(j.nome || "Paleta IA", j.cores || []);
        if (!pal) throw new Error("a IA devolveu cores que não dão paleta — tenta de novo");
        addCustom(pal);
        setPrefs({ palette: pal.id }, e);
        onToast(`paleta “${pal.name}” criada por ${j.model || "visão"} ✓`);
      } catch (err) {
        onError(errText(err));
      } finally {
        setBusy(null);
      }
    },
    [onError, onToast, setPrefs],
  );

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-ghost" aria-pressed={wall.kind === "shader"} onClick={() => saveWallpaper(SHADER_CHOICE)}>
          <Icon name="blur_on" size={18} />
          shader vivo
        </button>
        <button type="button" className="btn btn-ghost" aria-pressed={wall.kind === "photo"} onClick={() => localRef.current?.click()}>
          <Icon name="image" size={18} />
          {busy === "local" ? "abrindo…" : "do aparelho"}
        </button>
      </div>
      <input
        ref={localRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Escolher foto no aparelho"
        onChange={(e) => {
          void pickLocal(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />
      <input
        ref={cloudRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Enviar foto pra nuvem do Axion"
        onChange={(e) => {
          void uploadCloud(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />

      {wall.kind === "photo" && (
        <div className="provider-card t-xs flex flex-col gap-1.5" style={{ color: "var(--mut)" }}>
          <div className="flex items-center gap-2">
            <Icon name="check_circle" size={16} />
            <span className="min-w-0 truncate">
              em uso: <b style={{ color: "var(--text)" }}>{wall.name || "foto"}</b> ·{" "}
              {wall.src === "local" ? "no navegador" : "na nuvem do Axion"}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm self-start"
            disabled={busy === "ai"}
            onClick={(e) => void paletteByAI({ x: e.clientX, y: e.clientY })}
          >
            <Icon name="palette" size={16} />
            {busy === "ai" ? "a IA olhando a foto…" : "paleta por IA (visão)"}
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="sec-title t-caps" style={{ margin: 0 }}>
          nuvem do Axion
        </span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === "upload"} onClick={() => cloudRef.current?.click()}>
          <Icon name="cloud_upload" size={16} />
          {busy === "upload" ? "subindo…" : "enviar foto"}
        </button>
      </div>

      {cloud === null ? (
        <p className="t-xs" style={{ color: "var(--faint)" }}>
          sem acesso à lista (servidor antigo?) — as fotos do aparelho funcionam do mesmo jeito.
        </p>
      ) : cloud.length === 0 ? (
        <p className="t-xs" style={{ color: "var(--faint)" }}>
          nada na nuvem ainda — “enviar foto” manda a imagem pro servidor e ela aparece em qualquer tela logada.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {cloud.map((it) => {
            const active = wall.kind === "photo" && wall.src === "cloud" && wall.id === it.id;
            return (
              <div key={it.id} className="relative">
                <button
                  type="button"
                  className="swatch p-0"
                  aria-pressed={active}
                  title={it.name}
                  onClick={() => pickCloud(it)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${it.url}?key=${encodeURIComponent(getToken())}`}
                    alt={it.name}
                    className="h-16 w-full rounded-[10px] object-cover"
                    draggable={false}
                  />
                  <span className="t-xs truncate px-1 pb-0.5">{kb(it.bytes)}</span>
                </button>
                {delId === it.id ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-[12px]" style={{ background: "color-mix(in srgb, var(--c-bg) 82%, transparent)" }}>
                    <button type="button" className="btn btn-danger btn-sm" disabled={busy === "del:" + it.id} onClick={() => void removeCloud(it.id)}>
                      apagar
                    </button>
                    <button type="button" className="t-xs underline" onClick={() => setDelId(null)}>
                      manter
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="icon-btn absolute right-1 top-1"
                    style={{ width: 26, height: 26, background: "color-mix(in srgb, var(--c-bg) 70%, transparent)" }}
                    aria-label={`Apagar ${it.name}`}
                    onClick={() => setDelId(it.id)}
                  >
                    <Icon name="delete" size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
