"use client";
/**
 * Provedores na nuvem — cadastro, chave, modelos, teste e roteamento por tarefa.
 * A chave é digitada UMA vez e vai direto ao axiond, que guarda num arquivo fechado
 * (0600). Do servidor só volta a dica mascarada ("sk-…7f2a"); nada de chave fica no
 * navegador, em log ou em resposta da API.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Switch } from "@/components/ui/Field";
import {
  shortModel,
  type ModelCaps,
  type ModelInfo,
  type Provider,
  type ProviderKind,
} from "@/lib/providers/types";
import type { ProvidersApi } from "@/lib/providers/useProviders";

const CAPS: { key: keyof ModelCaps; label: string }[] = [
  { key: "reasoning", label: "raciocina" },
  { key: "vision", label: "visão" },
  { key: "tools", label: "tools" },
  { key: "streaming", label: "stream" },
];

const KIND_LABEL: Record<ProviderKind, string> = { openai: "OpenAI-compatible", anthropic: "Anthropic", gemini: "Google Gemini" };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** resultado do último teste, por modelo ("pid/mid") ou do provedor ("pid/") */
type TestLine = { pending: true } | { ok: boolean; ms: number; text: string };

function Label({ children }: { children: ReactNode }) {
  return (
    <span className="t-xs mb-1 block font-bold" style={{ color: "var(--mut)" }}>
      {children}
    </span>
  );
}

export function ProvidersPanel({
  api,
  onError,
  onToast,
}: {
  api: ProvidersApi;
  onError: (message: string) => void;
  onToast: (message: string) => void;
}) {
  const { state, busy, save, remove, discover, test, fav, patchModel, setRouting, lolPreset } = api;
  const [adding, setAdding] = useState(false);
  const [lolLog, setLolLog] = useState<string[] | null>(null);
  const [presetId, setPresetId] = useState("nim");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProviderKind>("openai");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  // "remover" pede confirmação inline; a confirmação some sozinha se a pessoa desistir
  useEffect(() => {
    if (!confirmDel) return;
    const t = window.setTimeout(() => setConfirmDel(null), 6000);
    return () => clearTimeout(t);
  }, [confirmDel]);

  if (!state) {
    return (
      <div className="provider-card t-sm" role="status" style={{ color: "var(--mut)" }}>
        este servidor ainda não tem o gateway de provedores — ele vem com o axiond da versão 0.11. Atualize o Axion no
        Termux para cadastrar chaves e usar modelos da nuvem.
      </div>
    );
  }

  const preset = state.presets.find((p) => p.id === presetId);
  const custom = presetId === "custom" || !preset;
  const saving = busy === "save:new";

  const startAdd = () => {
    const p = state.presets[0];
    setPresetId(p.id);
    setName(p.name);
    setKind(p.kind);
    setBaseUrl(p.baseUrl);
    setApiKey("");
    setAdding(true);
  };

  const onPreset = (id: string) => {
    setPresetId(id);
    const p = state.presets.find((x) => x.id === id);
    if (p) {
      setName(p.name);
      setKind(p.kind);
      setBaseUrl(p.baseUrl);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !apiKey.trim()) return;
    try {
      await save({
        preset: custom ? null : presetId,
        name: name.trim(),
        kind,
        baseUrl: baseUrl.trim().replace(/\/+$/, ""),
        apiKey: apiKey.trim(),
        enabled: true,
      });
      setApiKey("");
      setAdding(false);
      onToast(`"${name.trim()}" salvo — descubra os modelos`);
    } catch (err) {
      onError(errText(err));
    }
  };

  const ready = state.providers.filter((p) => p.enabled && p.hasKey);
  const options = [
    { value: "local", label: "Axion local" },
    ...ready.flatMap((p) => p.models.map((m) => ({ value: `${p.id}/${m.id}`, label: `${p.name} · ${m.label || shortModel(m.id)}` }))),
  ];

  return (
    <div className="flex flex-col gap-3">
      {state.providers.map((p) => (
        <ProviderCard
          key={p.id}
          p={p}
          api={api}
          confirmDel={confirmDel}
          setConfirmDel={setConfirmDel}
          onError={onError}
          onToast={onToast}
        />
      ))}

      {!adding ? (
        <button type="button" className="btn btn-ghost w-full" onClick={startAdd}>
          <Icon name="add" size={18} weight={700} />
          adicionar provedor
        </button>
      ) : (
        <form onSubmit={submit} className="provider-card flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-bold" style={{ color: "var(--text)" }}>
              novo provedor
            </span>
            <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label="Cancelar" onClick={() => setAdding(false)}>
              <Icon name="close" size={16} />
            </button>
          </div>

          <label className="block">
            <Label>provedor</Label>
            <select className="input w-full" value={presetId} onChange={(e) => onPreset(e.target.value)}>
              {state.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          {preset && (
            <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer" className="t-xs">
              criar chave em {new URL(preset.keyUrl).hostname} → {preset.keyNote}
            </a>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <Label>nome</Label>
              <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
            </label>
            {custom && (
              <label className="block">
                <Label>tipo de API</Label>
                <select className="input w-full" value={kind} onChange={(e) => setKind(e.target.value as ProviderKind)}>
                  {Object.entries(KIND_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <label className="block">
            <Label>endereço da API</Label>
            <input
              className="input w-full"
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.exemplo.com/v1"
              required
            />
          </label>

          <label className="block">
            <Label>chave da API</Label>
            <input
              className="input w-full"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="cole a chave"
              autoComplete="off"
              spellCheck={false}
              required
            />
          </label>

          <p className="t-xs" style={{ color: "var(--faint)" }}>
            a chave vai direto pro servidor do Axion (axiond) e fica num arquivo fechado. Ela nunca aparece nas
            respostas, nos logs nem no navegador.
          </p>

          <button type="submit" className="btn btn-primary" disabled={saving || !apiKey.trim()}>
            {saving ? "salvando…" : "salvar provedor"}
          </button>
        </form>
      )}

      <div className="sec-title t-caps">modelo por tarefa</div>
      <button
        type="button"
        className="btn btn-primary w-full"
        disabled={busy === "lol"}
        onClick={() =>
          lolPreset()
            .then((r) => {
              if (r.ok) {
                setLolLog(r.log);
                onToast("LOL-Mode configurado ✓");
              } else onError(r.error || "preset LOL falhou");
            })
            .catch((e) => onError(errText(e)))
        }
      >
        <Icon name="mood" size={18} weight={700} />
        {busy === "lol" ? "configurando…" : "⚡ Ativar LOL-Mode (Gemini + NIM grátis)"}
      </button>
      {lolLog && (
        <p className="provider-card t-xs" style={{ color: "var(--mut)" }} role="status">
          {lolLog.map((l, i) => (
            <span key={i} className="block">
              {l}
            </span>
          ))}
        </p>
      )}
      <p className="t-xs" style={{ color: "var(--faint)" }}>
        quando o compositor está em <b style={{ color: "var(--mut)" }}>Automático</b>, cada tarefa usa o modelo daqui.
        Base é quem conversa (o modo LOL usa o mesmo) · Código é quem programa · Pesquisa resume a busca ·
        Visão extrai paleta de wallpapers · Reserva assume se o titular falhar.
      </p>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <RoutingSelect label="base (conversa)" value={state.routing.chat} options={options} disabled={busy === "routing"} onChange={(v) => setRouting({ chat: v }).catch((e) => onError(errText(e)))} />
        <RoutingSelect label="código" value={state.routing.code} options={options} disabled={busy === "routing"} onChange={(v) => setRouting({ code: v }).catch((e) => onError(errText(e)))} />
        <RoutingSelect label="pesquisa" value={state.routing.research} options={options} disabled={busy === "routing"} onChange={(v) => setRouting({ research: v }).catch((e) => onError(errText(e)))} />
        <RoutingSelect label="visão (paleta)" value={state.routing.vision ?? "auto"} options={[{ value: "auto", label: "Automático (Gemini primeiro)" }, ...options]} disabled={busy === "routing"} onChange={(v) => setRouting({ vision: v }).catch((e) => onError(errText(e)))} />
        <RoutingSelect label="reserva" value={state.routing.fallback ?? ""} options={[{ value: "", label: "(sem reserva)" }, ...options]} disabled={busy === "routing"} onChange={(v) => setRouting({ fallback: v }).catch((e) => onError(errText(e)))} />
      </div>
    </div>
  );
}

function RoutingSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  // o modelo salvo pode ter saído da lista (provedor removido): mostra mesmo assim
  const all = options.some((o) => o.value === value) ? options : [{ value, label: value }, ...options];
  return (
    <label className="block">
      <Label>{label}</Label>
      <select className="input w-full" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {all.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ProviderCard({
  p,
  api,
  confirmDel,
  setConfirmDel,
  onError,
  onToast,
}: {
  p: Provider;
  api: ProvidersApi;
  confirmDel: string | null;
  setConfirmDel: (id: string | null) => void;
  onError: (message: string) => void;
  onToast: (message: string) => void;
}) {
  const { busy, save, remove, discover, test, fav, patchModel } = api;
  const [keyOpen, setKeyOpen] = useState(false);
  const [key, setKey] = useState("");
  const [res, setRes] = useState<Record<string, TestLine | undefined>>({});
  const pid = p.id;

  const toggle = (v: boolean) =>
    save({ id: pid, name: p.name, kind: p.kind, baseUrl: p.baseUrl, enabled: v }).catch((e) => onError(errText(e)));

  const saveKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim()) return;
    try {
      await save({ id: pid, name: p.name, kind: p.kind, baseUrl: p.baseUrl, apiKey: key.trim() });
      setKey("");
      setKeyOpen(false);
      onToast(`chave de "${p.name}" atualizada`);
    } catch (err) {
      onError(errText(err));
    }
  };

  const runDiscover = async () => {
    try {
      const models = await discover(pid);
      onToast(models.length ? `${models.length} modelo(s) em "${p.name}"` : `"${p.name}" não listou nenhum modelo`);
    } catch (e) {
      onError(`Não deu pra descobrir modelos em "${p.name}": ${errText(e)}`);
    }
  };

  const runTest = async (m?: ModelInfo) => {
    const k = m ? `${pid}/${m.id}` : `${pid}/`;
    setRes((r) => ({ ...r, [k]: { pending: true } }));
    try {
      const r = await test(pid, m?.id);
      setRes((r2) => ({
        ...r2,
        [k]: { ok: r.ok, ms: r.ms, text: r.ok ? (r.reply ? `“${r.reply.slice(0, 90)}”` : "conectou") : r.error || "falhou" },
      }));
    } catch (e) {
      setRes((r2) => ({ ...r2, [k]: { ok: false, ms: 0, text: errText(e) } }));
    }
  };

  const cardLine = res[`${pid}/`];
  const testing = busy === "test";

  return (
    <div className="provider-card flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[15px] font-bold" style={{ color: "var(--text)" }}>
            {p.name}
          </div>
          <div className="t-xs truncate" style={{ color: "var(--faint)" }}>
            chave:{" "}
            {p.hasKey ? (
              <span className="t-num">{p.keyHint}</span>
            ) : (
              <span style={{ color: "var(--amber)" }}>nenhuma — cadastre abaixo</span>
            )}
          </div>
        </div>
        <Switch checked={p.enabled} onChange={toggle} label={`Ativar ${p.name}`} />
      </div>

      <div className="t-xs break-all" style={{ color: "var(--faint)" }}>
        {KIND_LABEL[p.kind]} · {p.baseUrl}
      </div>

      {p.models.length > 0 && (
        <div className="flex flex-col gap-1">
          {p.models.map((m) => {
            const line = res[`${pid}/${m.id}`];
            const label = m.label || shortModel(m.id);
            return (
              <div key={m.id} className="flex flex-col">
                <div
                  className="flex items-center gap-1"
                  style={{ background: "color-mix(in srgb, var(--c-bg2) 45%, transparent)", borderRadius: 12 }}
                >
                  <button
                    type="button"
                    className="icon-btn shrink-0"
                    style={{ width: 32, height: 32 }}
                    aria-pressed={Boolean(m.fav)}
                    aria-label={m.fav ? `tirar ${label} dos favoritos` : `favoritar ${label}`}
                    title={m.fav ? "tirar dos favoritos" : "favoritar"}
                    onClick={() => fav(pid, m.id, !m.fav).catch((e) => onError(errText(e)))}
                  >
                    <Icon name="star" size={18} fill={Boolean(m.fav)} style={{ color: m.fav ? "var(--amber)" : "var(--faint)" }} />
                  </button>
                  <button
                    type="button"
                    className="min-w-0 flex-1 py-1 text-left"
                    title="testar este modelo"
                    disabled={!p.hasKey || testing}
                    onClick={() => void runTest(m)}
                  >
                    <span className="block truncate font-mono text-[12.5px] font-bold" style={{ color: "var(--text)" }}>
                      {label}
                    </span>
                    <span className="t-xs block truncate" style={{ color: "var(--faint)" }}>
                      {m.label ? m.id : KIND_LABEL[p.kind]}
                      {m.ctx ? ` · ${Math.round(m.ctx / 1000)}k ctx` : ""}
                    </span>
                  </button>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1 pr-1">
                    {CAPS.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        className={`cap ${m.caps[c.key] ? "cap--on" : ""}`}
                        aria-pressed={m.caps[c.key]}
                        title={`${c.label}: ${m.caps[c.key] ? "sim" : "não"} — toque para alternar`}
                        onClick={() =>
                          patchModel(pid, m.id, { caps: { [c.key]: !m.caps[c.key] } }).catch((e) => onError(errText(e)))
                        }
                      >
                        {c.label}
                      </button>
                    ))}
                  </span>
                </div>
                {line && <ResultLine line={line} className="pl-10" />}
              </div>
            );
          })}
        </div>
      )}

      {cardLine && <ResultLine line={cardLine} />}

      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!p.hasKey || busy === `disc:${pid}`} onClick={() => void runDiscover()}>
          <Icon name="travel_explore" size={16} />
          {busy === `disc:${pid}` ? "procurando…" : "descobrir modelos"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!p.hasKey || testing} onClick={() => void runTest(p.models[0])}>
          <Icon name="network_check" size={16} />
          {testing ? "testando…" : "testar conexão"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKeyOpen((v) => !v)} aria-expanded={keyOpen}>
          <Icon name="key" size={16} />
          {p.hasKey ? "trocar chave" : "cadastrar chave"}
        </button>
        {confirmDel === pid ? (
          <>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy === `del:${pid}`} onClick={() => remove(pid).catch((e) => onError(errText(e)))}>
              apagar
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(null)}>
              manter
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--red)" }} onClick={() => setConfirmDel(pid)}>
            <Icon name="delete" size={16} />
            remover
          </button>
        )}
      </div>

      {keyOpen && (
        <form className="flex flex-col gap-2 sm:flex-row" onSubmit={saveKey}>
          <input
            className="input min-w-0 flex-1"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="cole a nova chave"
            aria-label={`Chave da API de ${p.name}`}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!key.trim() || busy === `save:${pid}`}>
            salvar
          </button>
        </form>
      )}
    </div>
  );
}

function ResultLine({ line, className = "" }: { line: TestLine; className?: string }) {
  if ("pending" in line) {
    return (
      <p role="status" className={`t-xs py-1 ${className}`} style={{ color: "var(--mut)" }}>
        testando…
      </p>
    );
  }
  return (
    <p role="status" className={`t-xs py-1 ${className}`} style={{ color: line.ok ? "var(--green)" : "var(--red)" }}>
      {line.ok ? "✓" : "✗"} {line.ms} ms · {line.text}
    </p>
  );
}
