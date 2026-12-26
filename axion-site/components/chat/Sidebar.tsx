"use client";
/**
 * Sidebar — no desktop é um painel de vidro solto (m-2, cantos 22 px); no celular é uma
 * gaveta que desliza com mola por cima de um scrim. O mesmo corpo nos dois.
 * Apagar conversa confirma inline (nada de confirm() nativo).
 */
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import { SPRING } from "@/components/ui/Sheet";
import { personaNames } from "@/lib/persona";
import { useTheme } from "@/lib/theme/ThemeProvider";
import type { Health, SessionRow } from "@/lib/chat/useAxionChat";
import { APP_LABEL } from "@/lib/version";
import { statusOf } from "./status";

export interface SidebarProps {
  whoami: string;
  health: Health | null;
  sessions: SessionRow[];
  sid: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onMemories: () => void;
  /** abre a paleta de comandos (Ctrl K) — v1.3 Kurage */
  onPalette?: () => void;
}

function SessionItem({
  s,
  active,
  onOpen,
  onDelete,
}: {
  s: SessionRow;
  active: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [ask, setAsk] = useState(false);
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;

  // a confirmação some sozinha se a pessoa mudou de ideia
  useEffect(() => {
    if (!ask) return;
    const t = window.setTimeout(() => setAsk(false), 5000);
    return () => clearTimeout(t);
  }, [ask]);

  return (
    <div role="listitem" className="session-row" aria-current={active ? "true" : undefined}>
      {active && (
        <motion.span className="session-bg" layoutId="active-session" transition={full ? SPRING : { duration: 0 }} />
      )}
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left"
        onClick={() => onOpen(s.id)}
      >
        {s.mode === "code" && <Icon name="keyboard" size={14} />}
        <span className="flex-1 truncate">{s.title}</span>
      </button>
      {ask ? (
        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              setAsk(false);
              onDelete(s.id);
            }}
          >
            apagar
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsk(false)}>
            manter
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="icon-btn"
          style={{ width: 30, height: 30 }}
          aria-label={`Apagar "${s.title}"`}
          title="apagar"
          onClick={() => setAsk(true)}
        >
          <Icon name="close" size={15} />
        </button>
      )}
    </div>
  );
}

function SidebarBody(p: SidebarProps & { scope: string }) {
  const st = statusOf(p.health);
  return (
    <>
      <div className="flex items-center gap-2.5 px-2 pb-2">
        <AtomLogo size={30} spin={false} />
        <span className="font-display text-[19px] font-bold">{personaNames().assistant}</span>
        {p.whoami && (
          <span className="who-chip">
            <span className="truncate">{p.whoami}</span>
          </span>
        )}
        <span
          className="ml-auto rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-wide"
          style={{ color: "var(--mut)", borderColor: "var(--line)" }}
        >
          {APP_LABEL}
        </span>
      </div>
      <button type="button" onClick={p.onNew} className="nav-item nav-item--primary">
        <Icon name="add_comment" size={20} fill />
        Nova conversa
      </button>
      <a
        href="/term"
        className="nav-item font-mono text-[13px]"
        title="bash real em PTY — use Claude Code e Axion ao mesmo tempo"
      >
        <Icon name="terminal" size={18} />
        /term — terminal livre
      </a>
      <a
        href="https://github.com/SuXD-Dev/Axion/releases"
        target="_blank"
        rel="noreferrer"
        className="nav-item text-[13px]"
        title="Baixar o Axion for Windows (instalador de um clique)"
      >
        <Icon name="download" size={18} />
        Baixar para Windows
      </a>
      <button
        type="button"
        onClick={p.onMemories}
        className="nav-item text-[13px]"
        title="o que o Axion lembra de você, entre TODOS os chats"
      >
        <Icon name="psychology" size={20} />
        Memórias
      </button>
      {/* v1.3 Kurage: rótulo mono das conversas + atalho da paleta */}
      <div className="flex items-center justify-between px-2 pb-1.5">
        <span className="cp-section" style={{ padding: 0 }}>recentes</span>
        {p.onPalette && (
          <button
            type="button"
            className="cp-kbd cursor-pointer"
            onClick={p.onPalette}
            aria-label="Abrir a paleta de comandos (Ctrl K)"
            title="Ctrl K — buscar ação ou conversa"
          >
            Ctrl K
          </button>
        )}
      </div>
      <LayoutGroup id={p.scope}>
        <div role="list" aria-label="Conversas" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
          {p.sessions.map((s) => (
            <SessionItem key={s.id} s={s} active={s.id === p.sid} onOpen={p.onOpen} onDelete={p.onDelete} />
          ))}
          {p.sessions.length === 0 && (
            <div role="listitem" className="t-xs px-2.5 py-2" style={{ color: "var(--faint)" }}>
              nenhuma conversa ainda
            </div>
          )}
        </div>
      </LayoutGroup>
      <div className="border-t px-2.5 pt-2.5 text-[12.5px]" style={{ borderColor: "var(--line)", color: "var(--mut)" }} role="status">
        <span className={`status-dot ${st.live ? "beacon" : ""}`} style={{ background: st.color }} />
        {st.text}
        <div className="mt-1 truncate font-mono text-[10.5px] opacity-85">
          {p.health?.ok ? `${p.health.model?.slice(0, 34)} · ${p.health.engine} · ${p.health.threads} threads` : "—"}
        </div>
      </div>
    </>
  );
}

export function Sidebar({ open, onClose, ...rest }: SidebarProps & { open: boolean; onClose: () => void }) {
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;

  return (
    <>
      {/* desktop: painel de vidro solto */}
      <Glass
        as="aside"
        radius={22}
        rim={10}
        blur={20}
        aria-label="Menu"
        className="hidden w-[276px] shrink-0 flex-col gap-2.5 p-3.5 md:m-2 md:mr-0 md:flex"
      >
        <SidebarBody {...rest} scope="side-desktop" />
      </Glass>

      {/* celular: gaveta com mola + scrim */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="side-scrim"
            className="scrim md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {open && (
          <motion.div
            key="side-drawer"
            className="fixed inset-y-0 left-0 z-40 md:hidden"
            style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
            initial={{ x: "-104%" }}
            animate={{ x: 0, transition: full ? SPRING : { duration: 0.12 } }}
            exit={{ x: "-104%", transition: { duration: 0.2, ease: "easeIn" } }}
          >
            <Glass
              as="nav"
              radius={0}
              rim={10}
              blur={22}
              aria-label="Menu"
              className="flex h-full w-[min(84vw,320px)] flex-col gap-2.5 overflow-hidden p-3.5"
            >
              <SidebarBody {...rest} scope="side-mobile" />
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
