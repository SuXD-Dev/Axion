"use client";
/**
 * Composer — cápsula de vidro flutuando sobre o chat (a lista passa por baixo).
 * Duas fileiras: o texto em cima com a largura toda; embaixo o modo (Chat/Code, com a
 * pílula que desliza), busca web, raciocínio (só se o modelo suporta), modelo e enviar.
 * A altura vai para --composer-h no <html>: a lista reserva exatamente esse espaço.
 */
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import { SPRING } from "@/components/ui/Sheet";
import type { ChatMode, GenPrefs } from "@/lib/chat/useAxionChat";
import { useTheme } from "@/lib/theme/ThemeProvider";

const MODES: { id: ChatMode; label: string; icon: string; desc: string }[] = [
  { id: "chat", label: "Chat", icon: "chat_bubble", desc: "conversa normal — sem terminal" },
  { id: "code", label: "Work", icon: "keyboard", desc: "o Axion programa, testa e roda comandos (com sua aprovação)" },
  { id: "lol", label: "LOL", icon: "sentiment_very_satisfied", desc: "modo risada: humor em tudo, resolução em nada perdida" },
];

export function Composer({
  input,
  onInput,
  onSend,
  onStop,
  streaming,
  mode,
  onMode,
  gen,
  onGen,
  modelLabel,
  onPickModel,
  canThink,
  disclaimer,
}: {
  input: string;
  onInput: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  mode: ChatMode;
  onMode: (m: ChatMode) => void;
  gen: GenPrefs;
  onGen: (patch: Partial<GenPrefs>) => void;
  modelLabel: string;
  onPickModel: () => void;
  canThink: boolean;
  disclaimer: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;
  /** pop-up de aviso do NoThinking (V1.0): abrir antes de ativar */
  const [askNoThink, setAskNoThink] = useState(false);

  // Esc fecha o aviso (foco fica no botão de confirmar)
  useEffect(() => {
    if (!askNoThink) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setAskNoThink(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [askNoThink]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--composer-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    const ro = new ResizeObserver(set);
    ro.observe(el);
    set();
    return () => {
      ro.disconnect();
      root.style.removeProperty("--composer-h");
    };
  }, []);

  const toolBtn = (on: boolean, label: string, title: string, icon: string, flip: () => void, dimmed = false) => (
    <button
      type="button"
      className="icon-btn"
      style={{ width: 36, height: 36, opacity: dimmed ? 0.45 : undefined }}
      aria-pressed={on}
      aria-disabled={dimmed || undefined}
      aria-label={label}
      title={title}
      onClick={flip}
    >
      <Icon name={icon} size={20} fill={on} />
    </button>
  );

  return (
    <>
      {askNoThink && <NoThinkDialog onCancel={() => setAskNoThink(false)} onConfirm={() => { setAskNoThink(false); onGen({ noThink: true }); }} />}
    <div
      ref={ref}
      className="composer absolute inset-x-0 bottom-0 z-20 px-2 pt-2 md:px-5"
      style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="mx-auto w-full max-w-[52rem]">
        <Glass refract radius={24} rim={9} blur={18} className="flex flex-col gap-1 p-2 pl-3">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => onInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={
              mode === "code"
                ? "pede pro Axion trabalhar no terminal… (ele pensa antes de executar e pede sua aprovação)"
                : mode === "lol"
                  ? "pergunta qualquer coisa — o Axion responde rindo 😂"
                  : "pergunte ao Axion… ('pesquise na internet' p/ busca web)"
            }
            aria-label="Mensagem para o Axion"
          />
          <div className="flex items-center gap-1.5">
            <LayoutGroup id="mode">
              <div className="mode-switch" role="radiogroup" aria-label="Modo">
                {MODES.map((m) => {
                  const on = mode === m.id;
                  const code = m.id === "code";
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      title={m.desc}
                      className={`mode-chip ${code ? "mode-chip--code" : ""}`}
                      onClick={() => onMode(m.id)}
                    >
                      {on && (
                        <motion.span
                          className={`mode-pill ${code ? "mode-pill--code" : ""}`}
                          layoutId="mode-pill"
                          transition={full ? SPRING : { duration: 0 }}
                        />
                      )}
                      <Icon name={m.icon} size={15} fill={on} className="hidden sm:inline-block" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>
            {toolBtn(
              gen.web,
              "Busca na web",
              "Busca na web: o Axion pesquisa antes de responder",
              "travel_explore",
              () => onGen({ web: !gen.web }),
            )}
            {canThink &&
              toolBtn(
                gen.think,
                "Raciocínio",
                gen.noThink
                  ? "NoThinking ativo — desligue o modo pra usar o Think"
                  : gen.think
                    ? "Think ON: raciocínio numa dobra separada. Clique e cai pro NoThinking (AxionAI v1.0)"
                    : "NoThinking (AxionAI v1.0): a IA pensa ESCREVENDO — e se errar, apaga e reescreve. Clique pra voltar ao Think",
                "psychology",
                () => { if (!gen.noThink) onGen({ think: !gen.think }); },
                gen.noThink,
              )}
            {canThink && (
              <div className="relative">
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 36, height: 36, opacity: gen.noThink ? undefined : 0.62 }}
                  aria-pressed={gen.noThink}
                  aria-label="Modo NoThinking"
                  title={gen.noThink ? "NoThinking ON: o Axion responde SEM raciocínio. Clique pra desligar" : "Modo NoThinking: responde sem o raciocínio passo a passo (avançado)"}
                  onClick={() => (gen.noThink ? onGen({ noThink: false }) : setAskNoThink(true))}
                >
                  <Icon name="psychology_alt" size={20} fill={gen.noThink} />
                </button>
                {gen.noThink && (
                  <span
                    className="pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border px-1.5 font-mono text-[8.5px] font-bold tracking-wide"
                    style={{
                      color: "var(--amber)",
                      borderColor: "color-mix(in srgb, var(--c-warning) 55%, transparent)",
                      background: "color-mix(in srgb, var(--c-warning) 14%, var(--c-bg2) 80%)",
                    }}
                    aria-hidden="true"
                  >
                    NoThinking
                  </span>
                )}
              </div>
            )}
            {gen.noThink && (
              <span
                className="who-chip hidden max-w-[110px] sm:inline-flex"
                style={{
                  color: "var(--amber)",
                  borderColor: "color-mix(in srgb, var(--c-warning) 55%, transparent)",
                  background: "color-mix(in srgb, var(--c-warning) 12%, transparent)",
                }}
                title="NoThinking: responde sem raciocínio passo a passo"
              >
                NoThinking
              </span>
            )}
            <span className="flex-1" />
            {/* v1.3 Kurage: dicas de teclado mono, como no Kurage Dashboard */}
            <span
              className="mr-0.5 hidden items-center gap-1.5 sm:flex"
              style={{ color: "var(--faint)" }}
              aria-hidden="true"
            >
              <kbd className="cp-kbd">enter</kbd>
              <span className="font-mono text-[10.5px]">enviar</span>
              <kbd className="cp-kbd">shift+enter</kbd>
              <span className="font-mono text-[10.5px]">nova linha</span>
            </span>
            <button
              type="button"
              className="model-chip"
              onClick={onPickModel}
              title="Trocar modelo"
              aria-label={`Modelo: ${modelLabel}. Trocar modelo`}
            >
              <Icon name="smart_toy" size={16} />
              <span className="max-w-[76px] sm:max-w-[140px]">{modelLabel}</span>
            </button>
            {streaming ? (
              <button type="button" className="send-btn send-btn--stop" aria-label="Parar" title="parar" onClick={onStop}>
                <Icon name="stop_circle" size={21} fill />
              </button>
            ) : (
              <button type="button" className="send-btn" aria-label="Enviar" title="enviar" disabled={!input.trim()} onClick={() => onSend()}>
                <Icon name="send" size={19} fill />
              </button>
            )}
          </div>
        </Glass>
        <p className="t-xs mt-1.5 text-center" style={{ color: "var(--faint)" }}>
          {disclaimer}
          {mode === "code" && <b style={{ color: "var(--amber)" }}> · Work: comandos pedem sua aprovação</b>}
          {mode === "lol" && <b style={{ color: "var(--c-accent)" }}> · LOL: primeiro resolve, depois dá a risada 😄</b>}
          {gen.noThink && <b style={{ color: "var(--amber)" }}> · NoThinking ligado</b>}
        </p>
      </div>
    </div>
    </>
  );
}

/**
 * Aviso do NoThinking (V1.0) — diálogo próprio em vidro: é modo avançado, avisa o
 * que muda e só ativa no confirmar. Desligar é direto, sem pop-up.
 */
function NoThinkDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="nt-title">
      <div
        className="absolute inset-0"
        style={{ background: "color-mix(in srgb, var(--c-bg2) 66%, transparent)", WebkitBackdropFilter: "blur(6px)", backdropFilter: "blur(6px)" }}
        onClick={onCancel}
        aria-hidden="true"
      />
      <Glass radius={22} rim={12} blur={22} className="relative w-[min(92vw,420px)]">
        <div className="flex flex-col gap-3 p-6">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px]"
              style={{ background: "color-mix(in srgb, var(--c-warning) 16%, transparent)", color: "var(--amber)" }}
              aria-hidden="true"
            >
              <Icon name="psychology_alt" size={22} fill />
            </span>
            <h2 id="nt-title" className="t-body-lg font-bold" style={{ color: "var(--text)" }}>
              Modo NoThinking
            </h2>
          </div>
          <ul className="flex flex-col gap-2 pl-1 text-left">
            <li className="flex gap-2 t-sm" style={{ color: "var(--mut)" }}>
              <span aria-hidden="true" style={{ color: "var(--amber)" }}>·</span>
              É um modo avançado e perigoso: o Axion responde SEM o raciocínio passo a passo.
            </li>
            <li className="flex gap-2 t-sm" style={{ color: "var(--mut)" }}>
              <span aria-hidden="true" style={{ color: "var(--amber)" }}>·</span>
              Pode consumir bastante tokens em respostas longas.
            </li>
            <li className="flex gap-2 t-sm" style={{ color: "var(--mut)" }}>
              <span aria-hidden="true" style={{ color: "var(--amber)" }}>·</span>
              A IA pode errar mais sem pensar — use por sua conta e risco.
            </li>
          </ul>
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancelar
            </button>
            <button type="button" ref={confirmRef} className="btn btn-danger" onClick={onConfirm}>
              <Icon name="power_off" size={17} />
              Ativar NoThinking
            </button>
          </div>
        </div>
      </Glass>
    </div>
  );
}
