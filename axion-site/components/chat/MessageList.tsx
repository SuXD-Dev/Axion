"use client";
/**
 * Lista de mensagens. Cada linha é memoizada por identidade do objeto: durante o
 * streaming só a ÚLTIMA resposta re-renderiza (e reparsa o markdown) — as outras
 * nem passam pelo render de novo.
 * role="log" + aria-live="off": leitores de tela não leem cada token; o fim da
 * resposta é anunciado à parte (ver o role="status" no Shell).
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { memo, type RefObject } from "react";
import { A2uiCard } from "@/components/A2uiCard";
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import { parseA2uiSegments } from "@/lib/a2ui";
import type { Msg, Source } from "@/lib/chat/useAxionChat";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { Greeting, type Chip } from "./Greeting";
import { GeminiGreeting } from "./GeminiGreeting";
import { RevealText } from "./RevealText";
import { TypingIndicator } from "./TypingIndicator";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** raciocínio do modelo: numa dobra separada, aberta enquanto pensa, fechada no fim */
function ReasoningPanel({ text, live }: { text: string; live: boolean }) {
  // ~4 caracteres por token: só para dar noção de tamanho, não é contagem exata
  const approx = Math.max(1, Math.round(text.length / 4));
  return (
    <details className="reasoning" data-live={live ? "1" : "0"} open={live ? true : undefined}>
      <summary>
        <Icon name="psychology" size={18} />
        <span className="reasoning-label">{live ? "pensando…" : "raciocínio"}</span>
        <span className="t-num ml-auto text-[11px]" style={{ color: "var(--faint)" }}>
          ~{approx} tokens
        </span>
      </summary>
      <div className="reasoning-body">{text}</div>
    </details>
  );
}

/** fontes que a resposta usou — links numerados, cada um abre em aba nova */
function SourcesCard({ sources }: { sources: Source[] }) {
  const list = sources.filter((s) => /^https?:\/\//.test(s.url));
  if (!list.length) return null;
  return (
    <div className="sources">
      <span className="t-caps" style={{ color: "var(--faint)" }}>
        Fontes
      </span>
      {list.map((s, i) => (
        <a key={`${i}-${s.url}`} className="src-row" href={s.url} target="_blank" rel="noopener noreferrer nofollow">
          <span className="src-num">{i + 1}</span>
          <span className="src-text">
            <span className="src-title">{s.title || host(s.url)}</span>
            <span className="src-host">{host(s.url)}</span>
          </span>
          <Icon name="open_in_new" size={16} className="src-go" />
        </a>
      ))}
    </div>
  );
}

function UsageLine({ msg }: { msg: Msg }) {
  const u = msg.usage;
  const parts: string[] = [];
  if (u?.ms && u.ms > 0) parts.push(`${(u.ms / 1000).toFixed(1)} s`);
  if (u?.generated && u.ms && u.ms > 400) parts.push(`${Math.round(u.generated / (u.ms / 1000))} tok/s`);
  if (u?.prompt != null || u?.generated != null) parts.push(`${(u.prompt ?? 0) + (u.generated ?? 0)} tokens`);
  if (msg.model) parts.push(msg.model);
  if (!parts.length) return null;
  return (
    <div className="usage t-num">
      {parts.map((p) => (
        <span key={p}>{p}</span>
      ))}
    </div>
  );
}

const Row = memo(function Row({
  m,
  onCardAction,
  onCopy,
}: {
  m: Msg;
  onCardAction: (name: string, ctx: Record<string, unknown>) => void;
  onCopy: (text: string) => void;
}) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end py-2.5">
        <div className="bubble-u msg-anim-u max-w-[86%] whitespace-pre-wrap break-words px-4 py-3 text-[15.5px]">{m.content}</div>
      </div>
    );
  }
  return (
    <div className="flex gap-3 py-2.5">
      <div className="mt-0.5 shrink-0">
        <AtomLogo size={32} spin={false} />
      </div>
      <div className="bubble-a msg-anim-a min-w-0 flex-1 px-4 py-3">
        {m.reasoning && <ReasoningPanel text={m.reasoning} live={!m.done} />}
        {!m.done ? (
          <RevealText text={m.content} />
        ) : (
          parseA2uiSegments(m.content).map((seg, j) =>
            seg.type === "a2ui" ? (
              <A2uiCard key={j} src={seg.src} done={Boolean(m.done)} onAction={onCardAction} />
            ) : (
              <Markdown key={j} src={seg.src} />
            ),
          )
        )}
        <SourcesCard sources={m.sources || []} />
        <UsageLine msg={m} />
        {m.done && (
          <div className="msg-tools">
            <button type="button" className="msg-tool" onClick={() => onCopy(m.content)}>
              <Icon name="content_copy" size={13} />
              copiar
            </button>
          </div>
        )}
      </div>
    </div>
  );
});

export function MessageList({
  chatRef,
  greet,
  msgs,
  streaming,
  errBubble,
  onPickChip,
  onDemoCard,
  onCardAction,
  onCopy,
}: {
  chatRef: RefObject<HTMLDivElement | null>;
  greet: boolean;
  msgs: Msg[];
  streaming: boolean;
  errBubble: string | null;
  onPickChip: (c: Chip) => void;
  onDemoCard: () => void;
  onCardAction: (name: string, ctx: Record<string, unknown>) => void;
  onCopy: (text: string) => void;
}) {
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;
  const waiting = streaming && msgs[msgs.length - 1]?.role !== "assistant";
  return (
    <div
      ref={chatRef}
      className="chat-scroll absolute inset-0 overflow-y-auto overscroll-contain"
      role="log"
      aria-live="off"
      aria-label="Conversa"
    >
      <div
        className="mx-auto w-full max-w-[52rem] px-4 md:px-5"
        style={{
          paddingTop: "calc(72px + env(safe-area-inset-top, 0px))",
          paddingBottom: "calc(var(--composer-h, 120px) + 20px)",
        }}
      >
        <AnimatePresence initial={false}>
          {greet && (
            <motion.div
              key="greet"
              exit={
                full
                  ? { opacity: 0, y: -28, transition: { duration: 0.22 } }
                  : { opacity: 0, transition: { duration: 0.08 } }
              }
            >
              {useTheme().prefs.palette === "gemini" ? (
                <GeminiGreeting />
              ) : (
                <Greeting onPick={onPickChip} onDemoCard={onDemoCard} />
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {msgs.map((m, i) => (
          <Row key={i} m={m} onCardAction={onCardAction} onCopy={onCopy} />
        ))}
        {waiting && <TypingIndicator label={msgs[msgs.length - 1]?.reasoning ? "Pensando" : "Escrevendo"} />}
        {errBubble && (
          <div role="alert" className="err-bubble" style={{ animation: "ax-shake .4s ease" }}>
            {errBubble}
          </div>
        )}
      </div>
    </div>
  );
}
