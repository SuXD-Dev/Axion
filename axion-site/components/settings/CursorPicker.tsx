"use client";
/**
 * Cursor (AxionAI V1.0) — escolhe entre os presets desenhados no Axion e os arquivos
 * enviados pro servidor (.png/.cur/.ani/.svg…). Tudo aplica na hora (a regra global
 * <style id="ax-cursor"> é escrita pelo applier em lib/theme/cursors.ts) e viaja no
 * blob de sync pra outros aparelhos.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Field } from "@/components/ui/Field";
import { api, apiUpload } from "@/lib/api";
import {
  CURSOR_EVENT,
  CURSOR_PRESETS,
  loadCursor,
  saveCursor,
  type CursorItem,
  type CursorPrefs,
} from "@/lib/theme/cursors";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} kB`);
const dataUri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

export function CursorPicker({ onError, onToast }: { onError: (m: string) => void; onToast: (m: string) => void }) {
  const [prefs, setPrefs] = useState<CursorPrefs>(() => loadCursor());
  const [items, setItems] = useState<CursorItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [adv, setAdv] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => setPrefs(loadCursor());
    window.addEventListener(CURSOR_EVENT, sync);
    return () => window.removeEventListener(CURSOR_EVENT, sync);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const j = await api<{ items: CursorItem[] }>("/api/cursors");
      setItems(j.items);
    } catch {
      setItems(null); // servidor antigo (sem /api/cursors): só presets
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // confirmação de exclusão some sozinha (o padrão das folhas do Axion)
  useEffect(() => {
    if (!delId) return;
    const t = window.setTimeout(() => setDelId(null), 6000);
    return () => clearTimeout(t);
  }, [delId]);

  const patch = (p: Partial<CursorPrefs>) => saveCursor({ ...prefs, ...p });

  const upload = useCallback(
    async (f: File | undefined) => {
      if (!f) return;
      setBusy("upload");
      try {
        const j = await apiUpload<{ id: string; name: string; url: string }>("/api/cursor", f, f.name);
        await refresh();
        saveCursor({
          mode: "file",
          fileId: j.id,
          fileUrl: j.url,
          fileName: j.name || f.name,
          hotspotX: prefs.hotspotX ?? 16,
          hotspotY: prefs.hotspotY ?? 16,
          scale: prefs.scale ?? 1,
        });
        onToast("cursor enviado e aplicado ✓");
      } catch (e) {
        onError(errText(e));
      } finally {
        setBusy(null);
      }
    },
    [refresh, onError, onToast, prefs.hotspotX, prefs.hotspotY, prefs.scale],
  );

  const remove = async (id: string) => {
    setBusy("del:" + id);
    try {
      await api("/api/cursor?id=" + encodeURIComponent(id), { method: "DELETE" });
      const cur = loadCursor();
      if (cur.mode === "file" && cur.fileId === id) saveCursor({ mode: "system" });
      await refresh();
      onToast("cursor apagado");
    } catch (e) {
      onError(errText(e));
    } finally {
      setBusy(null);
      setDelId(null);
    }
  };

  const scale = prefs.scale ?? 1;
  const hx = prefs.hotspotX ?? 16;
  const hy = prefs.hotspotY ?? 16;

  return (
    <div className="flex flex-col gap-2.5">
      {/* presets — miniaturas com o próprio SVG */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          className="swatch"
          aria-pressed={prefs.mode === "system"}
          title="cursor do sistema"
          onClick={() => saveCursor({ mode: "system" })}
        >
          <span className="grid h-9 w-9 place-items-center self-center" style={{ color: "var(--acc2)" }}>
            <Icon name="mouse" size={24} />
          </span>
          <span className="t-xs truncate">
            <b style={{ color: "var(--text)" }}>Sistema</b>
          </span>
        </button>
        {CURSOR_PRESETS.map((p) => {
          const active = prefs.mode === "preset" && prefs.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className="swatch"
              aria-pressed={active}
              title={p.desc}
              onClick={() =>
                saveCursor({
                  mode: "preset",
                  preset: p.id,
                  hotspotX: p.hotspotX,
                  hotspotY: p.hotspotY,
                  scale: prefs.scale ?? 1,
                })
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dataUri(p.svg)} alt="" width={32} height={32} className="self-center" draggable={false} />
              <span className="t-xs truncate">
                <b style={{ color: "var(--text)" }}>{p.name}</b>
              </span>
            </button>
          );
        })}
      </div>

      {/* envio + lista da nuvem */}
      <div className="flex items-center justify-between">
        <span className="t-xs" style={{ color: "var(--faint)" }}>
          .png · .jpg · .webp · .svg · .ico · .cur · .ani (até 2 MB)
        </span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === "upload"} onClick={() => fileRef.current?.click()}>
          <Icon name="file_upload" size={16} />
          {busy === "upload" ? "subindo…" : "Enviar cursor…"}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.svg,.ico,.cur,.ani"
        className="sr-only"
        aria-label="Enviar arquivo de cursor"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.currentTarget.value = "";
        }}
      />

      {items !== null && items.length > 0 && (
        <div className="flex max-h-48 flex-col gap-1 overflow-y-auto pr-0.5">
          {items.map((it) => {
            const active = prefs.mode === "file" && prefs.fileId === it.id;
            return (
              <div key={it.id} className="provider-card flex items-center gap-2 py-2">
                <Icon name={active ? "check_circle" : "pointer"} size={17} style={{ color: active ? "var(--acc2)" : "var(--faint)" }} />
                <span className="min-w-0 flex-1 truncate t-xs" style={{ color: "var(--mut)" }}>
                  <b style={{ color: "var(--text)" }}>{it.name}</b> · {kb(it.bytes)}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={active}
                  onClick={() =>
                    saveCursor({
                      mode: "file",
                      fileId: it.id,
                      fileUrl: it.url,
                      fileName: it.name,
                      hotspotX: prefs.hotspotX ?? 16,
                      hotspotY: prefs.hotspotY ?? 16,
                      scale: prefs.scale ?? 1,
                    })
                  }
                >
                  aplicar
                </button>
                {delId === it.id ? (
                  <button type="button" className="btn btn-danger btn-sm" disabled={busy === "del:" + it.id} onClick={() => void remove(it.id)}>
                    confirmar
                  </button>
                ) : (
                  <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} aria-label={`Apagar ${it.name}`} onClick={() => setDelId(it.id)}>
                    <Icon name="delete" size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* tamanho */}
      <Field label="Tamanho" hint={`multiplica o cursor base de 32px (${scale.toFixed(2)}x)`}>
        <input
          type="range"
          className="range"
          min={0.5}
          max={3}
          step={0.25}
          value={scale}
          aria-label="Tamanho do cursor"
          disabled={prefs.mode === "system"}
          onChange={(e) => patch({ scale: Number(e.target.value) })}
        />
        <span className="t-num w-10 text-right" style={{ color: "var(--text)" }}>
          {scale.toFixed(2)}x
        </span>
      </Field>

      {/* avançado: ponto quente */}
      <button type="button" className="btn btn-ghost btn-sm self-start" aria-expanded={adv} onClick={() => setAdv((v) => !v)}>
        <Icon name="tune" size={16} />
        {adv ? "esconder avançado" : "avançado"}
      </button>
      {adv && (
        <div className="provider-card flex items-center gap-3">
          <label className="t-xs flex items-center gap-1.5" style={{ color: "var(--mut)" }}>
            ponto quente X
            <input
              type="number"
              className="input w-16"
              min={0}
              max={64}
              value={hx}
              aria-label="Ponto quente X"
              onChange={(e) => patch({ hotspotX: Math.min(64, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
            />
          </label>
          <label className="t-xs flex items-center gap-1.5" style={{ color: "var(--mut)" }}>
            Y
            <input
              type="number"
              className="input w-16"
              min={0}
              max={64}
              value={hy}
              aria-label="Ponto quente Y"
              onChange={(e) => patch({ hotspotY: Math.min(64, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
            />
          </label>
        </div>
      )}

      <button
        type="button"
        className="btn btn-ghost mt-1 w-full"
        disabled={prefs.mode === "system"}
        onClick={() => saveCursor({ mode: "system" })}
      >
        <Icon name="restart_alt" size={18} />
        Voltar pro cursor do sistema
      </button>
    </div>
  );
}
