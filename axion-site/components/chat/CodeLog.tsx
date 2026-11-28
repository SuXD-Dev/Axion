"use client";
/**
 * CodeLog — painel de logs do modo Code. No celular sobe do pé da tela cobrindo o
 * composer; no desktop fica solto em cima dele. A barra de aprovação aparece quando o
 * Axion pede para executar algo — o "auto-aprovar" é um switch de verdade.
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import { Switch } from "@/components/ui/Field";
import { SPRING } from "@/components/ui/Sheet";
import type { TLine } from "@/lib/chat/useAxionChat";
import { useTheme } from "@/lib/theme/ThemeProvider";

const DOT = "inline-block h-2.5 w-2.5 rounded-full";

export function CodeLog({
  open,
  tlog,
  cwd,
  pending,
  auto,
  onAuto,
  onClose,
  onClear,
  onApprove,
}: {
  open: boolean;
  tlog: TLine[];
  cwd: string;
  pending: { id: string; commands: string[] } | null;
  auto: boolean;
  onAuto: (v: boolean) => void;
  onClose: () => void;
  onClear: () => void;
  onApprove: (ok: boolean) => void;
}) {
  const logRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;

  // cada linha nova aparece embaixo: acompanha o fim do log
  useEffect(() => {
    const el = logRef.current;
    if (el && open) el.scrollTop = el.scrollHeight;
  }, [tlog.length, open, pending]);

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="codelog"
          aria-label="Logs do modo Code"
          className="absolute inset-x-0 bottom-0 z-40 flex h-[min(56vh,440px)] flex-col md:inset-x-3 md:h-[320px] md:bottom-[calc(var(--composer-h,120px)+8px)]"
          initial={full ? { y: "100%" } : { opacity: 0 }}
          animate={{ y: 0, opacity: 1, transition: full ? SPRING : { duration: 0.12 } }}
          exit={full ? { y: "100%", transition: { duration: 0.2, ease: "easeIn" } } : { opacity: 0, transition: { duration: 0.1 } }}
        >
          <Glass radius={0} rim={10} blur={22} className="flex min-h-0 flex-1 flex-col md:rounded-[20px]">
            <div className="flex items-center gap-2.5 border-b px-3 py-2 text-[12.5px]" style={{ borderColor: "var(--line)", color: "var(--mut)" }}>
              <span className="flex gap-1" aria-hidden="true">
                <i className={DOT} style={{ background: "var(--red)" }} />
                <i className={DOT} style={{ background: "var(--amber)" }} />
                <i className={DOT} style={{ background: "var(--c-surface2)" }} />
              </span>
              <span className="flex-1 truncate font-mono">axion (modo Code) — {cwd}</span>
              <a
                href="/term"
                className="btn btn-ghost btn-sm"
                title="bash livre, fora do modo Code"
              >
                /term ↗
              </a>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>
                limpar
              </button>
              <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} aria-label="Fechar logs" onClick={onClose}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div ref={logRef} className="flex-1 overflow-y-auto px-3.5 py-2.5 font-mono text-[12.8px] leading-relaxed">
              {tlog.length === 0 && <div className="tline t-sys">log limpo</div>}
              {tlog.map((l, i) => (
                <div key={i} className={`tline cold-streak ${l.cls}`}>
                  {l.cls === "t-cmd" ? "$ " : ""}
                  {l.text}
                </div>
              ))}
            </div>
            {pending && (
              <div className="approval p-3">
                <div className="mb-2 flex items-center gap-2 text-[13px] font-bold" style={{ color: "var(--amber)" }}>
                  <Icon name="shield" size={18} fill />
                  o Axion quer executar no SEU terminal:
                </div>
                <pre>{pending.commands.join("\n")}</pre>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onApprove(true)}>
                    <Icon name="check" size={17} weight={700} />
                    permitir
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => onApprove(false)}>
                    <Icon name="close" size={16} />
                    negar
                  </button>
                  <span className="ml-1 flex items-center gap-2 text-xs" style={{ color: "var(--mut)" }}>
                    <Switch checked={auto} onChange={onAuto} label="auto-aprovar nesta conversa" />
                    auto-aprovar nesta conversa
                  </span>
                </div>
              </div>
            )}
          </Glass>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
