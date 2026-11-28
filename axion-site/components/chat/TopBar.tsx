"use client";
/**
 * TopBar — vidro por cima do chat: a lista rola por baixo e é refratada/desfocada
 * (nível ultra → refração de verdade; área até REFRACT_MAX_AREA). A linha de base e a
 * sombra "acordam" com a rolagem (CSS scroll-driven, em globals.css).
 * v0.16: modo Work — átomo + logo do OS (Tux/maçã/janela/diabinho) e o nome do
 * assistente é o que o usuário escolheu (AxionAI v1.0, Ajustes → Geral).
 */
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import type { ChatMode, Health } from "@/lib/chat/useAxionChat";
import { personaNames } from "@/lib/persona";
import { detectOS, OSLogo, osName } from "./OSLogo";
import { statusOf } from "./status";

export function TopBar({
  whoami,
  health,
  searchHint,
  sideOpen,
  logsOn,
  mode,
  onMenu,
  onLogs,
  onSettings,
}: {
  whoami: string;
  health: Health | null;
  searchHint: string | null;
  sideOpen: boolean;
  logsOn: boolean;
  mode: ChatMode;
  onMenu: () => void;
  onLogs: () => void;
  onSettings: () => void;
}) {
  const st = statusOf(health);
  const brand = personaNames().assistant;
  const os = detectOS(health?.os ?? null);
  return (
    <Glass
      as="header"
      refract
      radius={0}
      rim={9}
      blur={18}
      className="topbar absolute inset-x-0 top-0 z-30 flex items-center gap-1 px-2 md:gap-2 md:px-4"
      style={{ height: "calc(56px + env(safe-area-inset-top, 0px))", paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <button type="button" className="icon-btn md:hidden" aria-label="Abrir menu" aria-expanded={sideOpen} onClick={onMenu}>
        <Icon name="menu" size={22} />
      </button>
      <div className="flex min-w-0 items-center gap-2">
        {mode === "code" ? (
          /* modo Work: átomo + logo do OS onde ele roda (v0.16) */
          <>
            <AtomLogo size={22} spin={false} />
            <OSLogo os={os} size={17} />
            <span className="font-display text-[17px] font-bold tracking-wide">
              {brand}
              <span style={{ color: "var(--amber)" }}>Work</span>
            </span>
          </>
        ) : (
          <>
            <AtomLogo size={22} spin={false} />
            <span className="font-display text-[17px] font-bold tracking-wide">{brand}</span>
          </>
        )}
        <span
          className={`status-dot md:hidden ${st.live ? "beacon" : ""}`}
          style={{ background: st.color }}
          title={st.text}
          aria-label={st.text}
          role="img"
        />
        {whoami && (
          <span className="who-chip max-w-[110px]">
            <span className="truncate">{whoami}</span>
          </span>
        )}
      </div>
      {searchHint && (
        <span
          className="pill cold-streak ml-1 hidden max-w-[42vw] sm:inline-flex"
          style={{
            color: "var(--acc2)",
            borderColor: "color-mix(in srgb, var(--c-primary) 40%, transparent)",
            background: "color-mix(in srgb, var(--c-primary) 10%, transparent)",
          }}
          role="status"
        >
          {searchHint}
        </span>
      )}
      <span className="flex-1" />
      <a href="/term" className="icon-btn" title="aba do terminal (bash de verdade)" aria-label="Terminal livre /term">
        <Icon name="terminal" size={19} />
      </a>
      <button
        type="button"
        className="icon-btn"
        aria-pressed={logsOn}
        aria-label="Logs do modo Work"
        title="logs do modo Work"
        onClick={onLogs}
      >
        <Icon name="computer" size={20} />
      </button>
      <button type="button" className="icon-btn" aria-label="Ajustes" title="ajustes" onClick={onSettings}>
        <Icon name="settings" size={20} />
      </button>
      {mode === "code" && <span className="sr-only">{osName(os)}</span>}
    </Glass>
  );
}
