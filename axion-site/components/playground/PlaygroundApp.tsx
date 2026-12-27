"use client";

/**
 * Playground do Axion — página pública de demonstração (GitHub Pages).
 *
 * Funciona SEM servidor e SEM conta:
 *   · modo Demo — respostas gravadas com typewriter (lib/playground/demo.ts);
 *   · modo Sua chave (BYOK) — a API key do visitante fica no localStorage deste
 *     navegador e o fetch vai DIRETO ao provedor OpenAI-compatible escolhido
 *     (lib/playground/byok.ts). Nada passa por servidor do Axion — esta página
 *     é estática.
 *
 * Reaproveita a identidade visual do app real: KurageField (oceano ASCII),
 * Glass, paletas e as bolhas do chat (bubble-u/bubble-a/Markdown).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import { GlassDefs } from "@/components/ui/GlassDefs";
import { Markdown } from "@/components/Markdown";
import { KurageField } from "@/components/chat/KurageField";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";
import { MotionConfig } from "motion/react";
import {
  DEMO_GREETING,
  demoAnswer,
  demoStream,
} from "@/lib/playground/demo";
import {
  PRESETS,
  byokStream,
  byokTest,
  hasKey,
  keyHint,
  loadBase,
  loadKey,
  loadModel,
  loadProviderId,
  presetById,
  saveBase,
  saveKey,
  saveModel,
  saveProviderId,
  type ByokTurn,
} from "@/lib/playground/byok";

interface PMsg {
  role: "user" | "assistant";
  content: string;
}

const REPO_URL = "https://github.com/SuXD-Dev/Axion";
const SUGGESTIONS = [
  "O que é o Axion?",
  "Como instalo no Termux?",
  "Roda no Windows?",
  "O que é o Kurage?",
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function PlaygroundApp() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <GlassDefs />
        <Screen />
      </MotionConfig>
    </ThemeProvider>
  );
}

function Screen() {
  // ---- estado da conversa ---------------------------------------------------
  const [msgs, setMsgs] = useState<PMsg[]>([]);
  const [follow, setFollow] = useState<string[] | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"demo" | "byok">("demo");
  const [toast, setToast] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // preferências persistidas
  const [providerId, setProviderId] = useState("openrouter");
  useEffect(() => {
    setProviderId(loadProviderId());
    const m = (localStorage.getItem("axpg_mode") as "demo" | "byok") || "demo";
    setMode(hasKey(loadProviderId()) && m === "byok" ? "byok" : "demo");
  }, []);

  const showToast = useCallback((t: string) => {
    setToast(t);
    setTimeout(() => setToast(""), 2600);
  }, []);

  // rolagem acompanha o streaming
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, streaming]);

  const byokCfg = useCallback(
    () => ({
      baseUrl: loadBase(providerId),
      apiKey: loadKey(providerId),
      model: loadModel(providerId),
    }),
    [providerId],
  );

  // ---- enviar ---------------------------------------------------------------
  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || streaming) return;
      setErr("");
      setFollow(null);

      if (mode === "byok" && !hasKey(providerId)) {
        setSheetOpen(true);
        showToast("coloque sua API key pra conversar de verdade");
        return;
      }

      const history: ByokTurn[] = msgs
        .filter((m) => m.content.trim())
        .map((m) => ({ role: m.role, content: m.content }));

      setMsgs((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
      setStreaming(true);
      const ac = new AbortController();
      abortRef.current = ac;

      const patch = (chunk: string) =>
        setMsgs((m) => {
          const cp = m.slice();
          const last = cp[cp.length - 1];
          cp[cp.length - 1] = { ...last, content: last.content + chunk };
          return cp;
        });

      try {
        if (mode === "demo") {
          await sleep(360); // "pensando…"
          for await (const chunk of demoStream(text, ac.signal)) patch(chunk);
          setFollow(demoAnswer(text).follow ?? null);
        } else {
          for await (const chunk of byokStream(byokCfg(), history, ac.signal)) patch(chunk);
        }
      } catch (e) {
        const name = (e as Error).name;
        if (name !== "AbortError") setErr((e as Error).message || "algo falhou");
        // remove bolha do assistente se ficou vazia
        setMsgs((m) => (m[m.length - 1]?.content ? m : m.slice(0, -1)));
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [msgs, streaming, mode, providerId, byokCfg, showToast],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  // troca de modo: sem chave → abre os ajustes
  const switchMode = useCallback(
    (next: "demo" | "byok") => {
      setMode(next);
      try {
        localStorage.setItem("axpg_mode", next);
      } catch {}
      if (next === "byok" && !hasKey(providerId)) {
        setSheetOpen(true);
        showToast("escolha o provedor e cole sua API key");
      }
    },
    [providerId, showToast],
  );

  const modeLabel = mode === "demo" ? "Demo" : presetById(providerId).name;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <KurageField />
        <div className="wallpaper-veil" />
      </div>

      <TopBar modeLabel={modeLabel} />

      {/* conversa */}
      <div ref={scrollRef} className="chat-scroll relative flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-[46rem] flex-col px-4 pb-6 pt-3 md:px-5">
          {msgs.length === 0 ? <Hero onPick={(s) => send(s)} /> : null}
          {msgs.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="flex justify-end py-2.5">
                <div className="bubble-u msg-anim-u max-w-[86%] whitespace-pre-wrap break-words px-4 py-3 text-[15.5px]">
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={i} className="flex gap-3 py-2.5">
                <div className="mt-0.5 shrink-0">
                  <AtomLogo size={30} spin={false} />
                </div>
                <div className="bubble-a msg-anim-a min-w-0 flex-1 px-4 py-3">
                  {m.content ? (
                    <Markdown src={m.content} />
                  ) : (
                    <span className="typing-dots" aria-label="digitando">
                      <i /><i /><i />
                    </span>
                  )}
                </div>
              </div>
            ),
          )}
          {follow && !streaming ? (
            <div className="flex flex-wrap gap-2 pb-2 pl-11 pt-1">
              {follow.map((f) => (
                <button key={f} type="button" className="chip-suggest" onClick={() => send(f)}>
                  {f}
                </button>
              ))}
            </div>
          ) : null}
          {err ? (
            <div role="alert" className="err-bubble" style={{ animation: "ax-shake .4s ease" }}>
              {err}
            </div>
          ) : null}
        </div>
      </div>

      <Composer
        mode={mode}
        modeLabel={modeLabel}
        providerId={providerId}
        streaming={streaming}
        onSend={send}
        onStop={stop}
        onMode={switchMode}
        onOpenSettings={() => setSheetOpen(true)}
        taRef={taRef}
      />

      {sheetOpen ? (
        <ByokSheet
          providerId={providerId}
          onClose={() => setSheetOpen(false)}
          onSaved={(id, msg) => {
            setProviderId(id);
            saveProviderId(id);
            setSheetOpen(false);
            showToast(msg);
          }}
          showToast={showToast}
        />
      ) : null}

      {toast ? (
        <div
          className="toast"
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: "110px",
            transform: "translateX(-50%)",
            zIndex: 120,
            animation: "ax-pop .4s cubic-bezier(.18,1.2,.3,1) both",
          }}
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}

// ---- topo -------------------------------------------------------------------

function TopBar({ modeLabel }: { modeLabel: string }) {
  return (
    <Glass
      as="header"
      radius={0}
      className="relative z-20 flex items-center gap-3 px-4 py-3 md:px-5"
      style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}
    >
      <AtomLogo size={26} spin={false} />
      <span className="t-h2 text-grad">Axion</span>
      <span className="t-caps rounded-full px-2.5 py-1" style={{ color: "var(--acc2)", border: "1px solid var(--line2)" }}>
        Playground · {modeLabel}
      </span>
      <span className="flex-1" />
      <a
        className="icon-btn"
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Repositório no GitHub"
        title="Repositório no GitHub"
      >
        <Icon name="code" size={20} />
      </a>
    </Glass>
  );
}

// ---- herói (primeira visita) --------------------------------------------------

function Hero({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="flex flex-col items-center pt-[8vh] text-center">
      <div style={{ animation: "ax-floaty 5s ease-in-out infinite" }}>
        <AtomLogo size={76} spin />
      </div>
      <h1 className="t-display mt-5">
        <span className="text-grad">Converse com o oceano</span>
      </h1>
      <p className="t-body-lg mt-3 max-w-[34rem]" style={{ color: "var(--mut)" }}>
        Prévia pública do Axion — <strong style={{ color: "var(--c-text)" }}>sem conta, sem install</strong>.
        No modo <strong style={{ color: "var(--c-text)" }}>Demo</strong> ele responde sozinho, nada sai do seu
        navegador. No modo <strong style={{ color: "var(--c-text)" }}>Sua chave</strong>, uma API key sua conecta a
        uma IA real — a chave fica só aqui no seu navegador.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="chip-suggest" onClick={() => onPick(s)}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- compositor ---------------------------------------------------------------

function Composer({
  mode,
  modeLabel,
  providerId,
  streaming,
  onSend,
  onStop,
  onMode,
  onOpenSettings,
  taRef,
}: {
  mode: "demo" | "byok";
  modeLabel: string;
  providerId: string;
  streaming: boolean;
  onSend: (t: string) => void;
  onStop: () => void;
  onMode: (m: "demo" | "byok") => void;
  onOpenSettings: () => void;
  taRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const [text, setText] = useState("");

  const submit = () => {
    if (!text.trim() || streaming) return;
    onSend(text);
    setText("");
    const ta = taRef.current;
    if (ta) ta.style.height = "auto";
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const grow = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 132) + "px";
  };

  const keyOk = mode === "demo" || hasKey(providerId);

  return (
    <Glass
      as="footer"
      radius={0}
      className="relative z-20 px-3 pb-3 pt-2 md:px-5"
      style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto w-full max-w-[46rem]">
        <div className="mb-2 flex items-center gap-2">
          <div className="seg" role="tablist" aria-label="Modo de resposta">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "demo"}
              className="seg-item"
              onClick={() => onMode("demo")}
            >
              <span className="relative z-10">Demo</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "byok"}
              className="seg-item"
              onClick={() => onMode("byok")}
            >
              <span className="relative z-10">Sua chave</span>
            </button>
            <span
              className="seg-pill"
              style={{
                width: "50%",
                transform: mode === "demo" ? "translateX(0)" : "translateX(100%)",
                transition: "transform .25s var(--ease-out)",
              }}
            />
          </div>
          <span className="flex-1" />
          <button
            type="button"
            className="icon-btn"
            style={{ position: "relative" }}
            onClick={onOpenSettings}
            aria-label="Ajustes da API key"
            title={mode === "demo" ? "Modos e chave" : `${modeLabel} · ajustes`}
          >
            <Icon name="key" size={20} />
            {!keyOk ? <span className="key-dot" /> : null}
          </button>
        </div>

        <div className="composer-row">
          <textarea
            ref={taRef}
            className="composer-ta"
            rows={1}
            value={text}
            onChange={grow}
            onKeyDown={onKey}
            placeholder={
              mode === "demo"
                ? "Pergunte sobre o Axion (demo, respostas gravadas)…"
                : `Conversa real via ${modeLabel} — sua key, seu navegador…`
            }
            aria-label="Mensagem"
          />
          {streaming ? (
            <button type="button" className="icon-btn send" onClick={onStop} aria-label="Parar resposta">
              <Icon name="stop" size={22} />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn send"
              onClick={submit}
              disabled={!text.trim()}
              aria-label="Enviar"
            >
              <Icon name="arrow_upward" size={22} />
            </button>
          )}
        </div>
        <p className="t-xs mt-2 px-1" style={{ color: "var(--faint)" }}>
          {mode === "demo"
            ? "Demo: respostas gravadas sobre o projeto — nada é enviado."
            : "Sua API key fica no localStorage deste navegador e vai direto ao provedor."}
        </p>
      </div>
    </Glass>
  );
}

// ---- folha de ajustes (BYOK) ----------------------------------------------------

function ByokSheet({
  providerId,
  onClose,
  onSaved,
  showToast,
}: {
  providerId: string;
  onClose: () => void;
  onSaved: (id: string, msg: string) => void;
  showToast: (t: string) => void;
}) {
  const [id, setId] = useState(providerId);
  const [key, setKey] = useState(() => loadKey(providerId));
  const [model, setModel] = useState(() => loadModel(providerId));
  const [base, setBase] = useState(() => loadBase(providerId));
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState("");

  const preset = presetById(id);
  const isCustom = id === "custom";

  // trocar de provedor dentro da folha carrega as credenciais salvas dele
  const pick = (next: string) => {
    setId(next);
    setKey(loadKey(next));
    setModel(loadModel(next));
    setBase(loadBase(next));
    setResult("");
  };

  const save = () => {
    if (!isCustom && !base) setBase(preset.baseUrl);
    saveKey(id, key);
    saveModel(id, model);
    saveBase(id, base);
    if (key.trim()) onSaved(id, `salvo — ${preset.name} · chave ${keyHint(key)}`);
    else onSaved(id, `salvo — ${preset.name} (sem chave ainda)`);
  };

  const test = async () => {
    if (!isCustom && !base) setBase(preset.baseUrl);
    setTesting(true);
    setResult("");
    const r = await byokTest({ baseUrl: base || preset.baseUrl, apiKey: key, model });
    setTesting(false);
    if (r.ok) setResult(`✓ conexão ok · ${r.ms} ms${r.models !== undefined ? ` · ${r.models} modelos` : ""}`);
    else setResult(`✗ ${r.error || "falhou"} · ${r.ms} ms`);
  };

  return (
    <div className="scrim grid place-items-center p-4" style={{ zIndex: 100, backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }} onClick={onClose}>
      <Glass
        radius={26}
        rim={14}
        blur={22}
        className="w-[min(92vw,440px)] p-6"
        style={{ animation: "ax-pop .5s cubic-bezier(.18,1.2,.3,1) both" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <Icon name="key" size={22} />
          <h2 className="t-h1">Sua chave (API)</h2>
          <span className="flex-1" />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="t-sm mt-2" style={{ color: "var(--mut)" }}>
          A chave fica só no <strong>localStorage deste navegador</strong> e o chat fala direto com o provedor —
          nada passa por servidores do Axion (esta página é estática).
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`pill ${id === p.id ? "pill-on" : ""}`}
              aria-pressed={id === p.id}
              onClick={() => pick(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <p className="t-xs mt-2" style={{ color: "var(--faint)" }}>
          {preset.note}
          {preset.keyUrl ? (
            <>
              {" "}
              <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acc2)" }}>
                criar chave ↗
              </a>
            </>
          ) : null}
        </p>

        {isCustom ? (
          <label className="mt-4 block">
            <span className="t-caps" style={{ color: "var(--faint)" }}>URL base (até /v1)</span>
            <input
              className="input mt-1 w-full"
              placeholder="http://localhost:1234/v1"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              spellCheck={false}
              autoCapitalize="none"
            />
          </label>
        ) : null}

        <label className="mt-4 block">
          <span className="t-caps" style={{ color: "var(--faint)" }}>
            API key {key ? `· ${keyHint(key)}` : ""}
          </span>
          <input
            className="input mt-1 w-full"
            type="password"
            placeholder="sk-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <label className="mt-4 block">
          <span className="t-caps" style={{ color: "var(--faint)" }}>Modelo</span>
          <input
            className="input mt-1 w-full"
            placeholder={preset.model || "ex.: meu-modelo"}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            spellCheck={false}
            autoCapitalize="none"
          />
        </label>

        {result ? (
          <p className="t-sm mt-3" style={{ color: result.startsWith("✓") ? "var(--c-ok, var(--c-primary))" : "var(--c-danger)" }}>
            {result}
          </p>
        ) : null}

        <div className="mt-5 flex gap-2">
          <button type="button" className="btn btn-ghost flex-1" onClick={test} disabled={testing || !key.trim()}>
            {testing ? "testando…" : "Testar conexão"}
          </button>
          <button type="button" className="btn btn-primary flex-1" onClick={save}>
            Salvar
          </button>
        </div>
      </Glass>
    </div>
  );
}
