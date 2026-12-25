"use client";
/**
 * LocalModelsPicker (v1.2) — modelos LOCAIS no aparelho: catálogo curado com
 * download DIRETO do app (barra de progresso de verdade, consultando
 * /api/models/download), lista dos instalados e troca do modelo ativo.
 *
 * O usuário pediu: LiteRT-LM como engine raiz com GPU e "bota o download
 * DIRETO no app e no Site" — aqui é o Site. A Gemma 4 E2B (.litertlm) roda
 * via LiteRT-LM; os .gguf continuam no llama.cpp.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { api } from "@/lib/api";

type CatalogItem = {
  id: string;
  engine: "litert" | "llama";
  file: string;
  name: string;
  size_mb: number;
  url: string;
  desc: string;
};

type InstalledItem = { file: string; engine: string; size: number; active: boolean };
type DownloadState = { running: boolean; done: boolean; file: string; got: number; total: number; pct: number; error: string };

const fmtMB = (b: number) => `${Math.max(1, Math.round(b / 1048576))} MB`;

export function LocalModelsPicker({ onToast }: { onToast: (m: string) => void }) {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [installed, setInstalled] = useState<InstalledItem[]>([]);
  const [active, setActive] = useState("");
  const [engine, setEngine] = useState("llama.cpp");
  const [dl, setDl] = useState<DownloadState | null>(null);
  const pollRef = useRef<number | null>(null);

  const reload = useCallback(async () => {
    try {
      const [cat, inst] = await Promise.all([
        api<CatalogItem[]>("/api/models/catalog"),
        api<{ models: InstalledItem[]; active: string; engine: string }>("/api/models/installed"),
      ]);
      setCatalog(Array.isArray(cat) ? cat : []);
      setInstalled(inst?.models ?? []);
      setActive(inst?.active ?? "");
      setEngine(inst?.engine ?? "llama.cpp");
    } catch {
      /* daemon fora do ar: catálogo ainda renderiza */
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // baixa o progresso enquanto um download roda
  useEffect(() => {
    if (!dl?.running) { if (pollRef.current) window.clearInterval(pollRef.current); return; }
    pollRef.current = window.setInterval(async () => {
      try {
        const s = await api<DownloadState>("/api/models/download");
        setDl(s);
        if (!s.running) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          reload();
          onToast(s.error ? `Download falhou: ${s.error}` : `${s.file} baixado — ative em “Usar”`);
        }
      } catch { /* rede piscou: segue tentando */ }
    }, 1200);
    return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
  }, [dl?.running, reload, onToast]);

  const startDownload = async (item: CatalogItem) => {
    try {
      await api("/api/models/download", { method: "POST", body: JSON.stringify({ url: item.url, file: item.file, min_bytes: item.size_mb * 1000000 * 0.9 }) });
      setDl({ running: true, done: false, file: item.file, got: 0, total: item.size_mb * 1048576, pct: 0, error: "" });
    } catch {
      onToast("Não deu pra começar o download");
    }
  };

  const selectModel = async (file: string) => {
    try {
      const r = await api<{ ok: boolean; note?: string }>("/api/models/select", { method: "POST", body: JSON.stringify({ file }) });
      onToast(r?.ok ? `${file} escolhido — reinicie o axiond pra ativar` : "Não deu pra trocar");
      reload();
    } catch {
      onToast("Não deu pra trocar o modelo");
    }
  };

  const has = (file: string) => installed.some((m) => m.file === file);

  return (
    <div className="flex flex-col gap-2">
      {/* motor no ar */}
      <div className="flex items-center gap-2 t-xs" style={{ color: "var(--faint)" }}>
        <Icon name={engine === "litert" ? "speed" : "computer"} size={15} />
        motor ativo: <b style={{ color: "var(--txt)" }}>{engine === "litert" ? "LiteRT-LM (GPU)" : "llama.cpp (CPU)"}</b>
      </div>

      {/* catálogo */}
      {catalog.map((m) => (
        <div key={m.id} className="model-row" role="group" aria-label={m.name}>
          <span className="grid w-7 shrink-0 place-items-center">
            <Icon name={m.engine === "litert" ? "speed" : "computer"} size={20} style={{ color: m.engine === "litert" ? "var(--acc2)" : "var(--faint)" }} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-bold">{m.name}</span>
            <span className="t-xs block" style={{ color: "var(--faint)" }}>
              {m.desc}
            </span>
          </span>
          <span className="flex items-center gap-1">
            {active === m.file ? (
              <span className="cap cap--on">no ar</span>
            ) : has(m.file) ? (
              <button type="button" className="chip-btn" onClick={() => selectModel(m.file)}>
                usar
              </button>
            ) : (
              <button
                type="button"
                className="chip-btn"
                disabled={!!dl?.running}
                onClick={() => startDownload(m)}
              >
                baixar {Math.round(m.size_mb / 100) / 10}GB
              </button>
            )}
          </span>
        </div>
      ))}

      {/* barra de progresso do download corrente */}
      {dl && (dl.running || (!dl.done && dl.pct === 0)) && (
        <div className="flex flex-col gap-1" role="status" aria-label={`baixando ${dl.file}`}>
          <div className="flex justify-between t-xs">
            <span className="truncate">baixando {dl.file}…</span>
            <span>{dl.pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: "var(--surface2)" }}>
            <div className="h-full rounded-full transition-[width]" style={{ width: `${dl.pct}%`, background: "var(--acc)" }} />
          </div>
          <div className="t-xs" style={{ color: "var(--faint)" }}>
            {fmtMB(dl.got)} {dl.total ? `de ${fmtMB(dl.total)}` : ""}
          </div>
        </div>
      )}
      {dl && !dl.running && dl.error && (
        <p className="t-xs" style={{ color: "var(--danger, #e5484d)" }}>
          {dl.file}: {dl.error}
        </p>
      )}

      {/* instalados fora do catálogo (manualmente colocados em ~/Axion/models) */}
      {installed.filter((m) => !catalog.some((c) => c.file === m.file)).length > 0 && (
        <>
          <div className="sec-title t-caps">instalados manualmente</div>
          {installed
            .filter((m) => !catalog.some((c) => c.file === m.file))
            .map((m) => (
              <div key={m.file} className="model-row" role="group">
                <span className="grid w-7 shrink-0 place-items-center">
                  <Icon name={m.engine === "litert" ? "speed" : "computer"} size={18} style={{ color: "var(--faint)" }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{m.file}</span>
                  <span className="t-xs" style={{ color: "var(--faint)" }}>{fmtMB(m.size)}</span>
                </span>
                {active === m.file ? (
                  <span className="cap cap--on">no ar</span>
                ) : (
                  <button type="button" className="chip-btn" onClick={() => selectModel(m.file)}>
                    usar
                  </button>
                )}
              </div>
            ))}
        </>
      )}
    </div>
  );
}
