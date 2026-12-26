"use client";
/**
 * CommandPalette (v1.3 Kurage) — o ⌘K/Ctrl K do Axion.
 *
 * Kurage Dashboard traz "History · Ctrl K" e um command palette de vidro; o Axion
 * ganhou o mesmo, no idioma da casa: AÇÕES (nova conversa, modos, ajustes, /term…)
 * e RECENTES (as conversas do servidor), filtradas juntas.
 *
 *   · teclado: ↑↓ move · ⏎ abre · esc fecha · Home/End nos extremos;
 *   · foco volta pra quem o abriu; scrim clica-fora fecha;
 *   · a11y: dialog + listbox + aria-activedescendant, estados de vazio prontos.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import type { SessionRow } from "@/lib/chat/useAxionChat";
import { personaNames } from "@/lib/persona";

export interface PaletteAction {
  id: string;
  label: string;
  /** descrição curta que aparece à direita (mono) */
  hint?: string;
  icon: string;
  run: () => void;
}

/** tira acento e lowercase — "memórias" acha "memorias" */
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

interface Row {
  key: string;
  label: string;
  hint?: string;
  icon: string;
  group: "actions" | "recent";
  run: () => void;
  active?: boolean;
}

export function CommandPalette({
  open,
  onClose,
  actions,
  sessions,
  sid,
  onOpenSession,
}: {
  open: boolean;
  onClose: () => void;
  actions: PaletteAction[];
  sessions: SessionRow[];
  sid: string | null;
  onOpenSession: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const rows = useMemo<Row[]>(() => {
    const nq = norm(q.trim());
    const hit = (s: string) => !nq || norm(s).includes(nq);
    const out: Row[] = [];
    for (const a of actions) if (hit(a.label)) out.push({ key: `a:${a.id}`, label: a.label, hint: a.hint, icon: a.icon, group: "actions", run: a.run });
    for (const s of sessions) if (hit(s.title)) out.push({ key: `s:${s.id}`, label: s.title, icon: s.mode === "code" ? "keyboard" : "chat_bubble", group: "recent", run: () => onOpenSession(s.id), active: s.id === sid });
    return out.slice(0, 30);
  }, [q, actions, sessions, sid, onOpenSession]);

  // reset a cada abertura + foco no campo
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    setQ("");
    setIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30);
    return () => {
      window.clearTimeout(t);
      prev?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // trava a busca quando fecha pra não vazar índice antigo
  useEffect(() => { if (!open) { setQ(""); setIdx(0); } }, [open]);

  const step = (d: number) => {
    if (!rows.length) return;
    setIdx((i) => (i + d + rows.length) % rows.length);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); step(1); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); step(-1); return; }
      if (e.key === "Home") { e.preventDefault(); setIdx(0); return; }
      if (e.key === "End") { e.preventDefault(); setIdx(Math.max(0, rows.length - 1)); return; }
      if (e.key === "Enter") {
        e.preventDefault();
        const r = rows[idx];
        if (r) { onClose(); r.run(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, rows, idx, onClose]);

  // item ativo sempre visível
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${idx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [idx, rows.length, open]);

  const pick = (r: Row) => { onClose(); r.run(); };
  const brand = personaNames().assistant;
  let last: string | null = null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cp-scrim"
          className="scrim"
          style={{ zIndex: 58 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
        />
      )}
      {open && (
        <motion.div
          key="cp-panel"
          className="fixed left-1/2 top-[13vh] z-[59] w-[min(94vw,640px)] -translate-x-1/2"
          initial={{ opacity: 0, y: -14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.985 }}
          transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label={`Paleta de comandos do ${brand}`}
        >
          <Glass radius={18} rim={8} blur={20} specular={false} className="overflow-hidden">
            {/* busca */}
            <div className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: "var(--line)" }}>
              <Icon name="search" size={19} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setIdx(0); }}
                className="t-body flex-1 bg-transparent outline-none"
                style={{ color: "var(--text)" }}
                placeholder="buscar ação ou conversa…"
                aria-label="Buscar ação ou conversa"
                aria-controls="cp-list"
                aria-activedescendant={rows[idx] ? `cp-${rows[idx].key}` : undefined}
                role="combobox"
                aria-expanded="true"
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className="cp-kbd">esc</kbd>
            </div>

            {/* lista */}
            <div ref={listRef} role="listbox" id="cp-list" aria-label="Resultados" className="max-h-[52vh] overflow-y-auto p-1.5">
              {rows.length === 0 && (
                <div className="t-sm px-3.5 py-6 text-center" style={{ color: "var(--faint)" }}>
                  nada com esse nome — tenta outra palavra
                </div>
              )}
              {rows.map((r, i) => {
                const header = r.group !== last ? (r.group === "actions" ? "ações" : "recentes") : null;
                last = r.group;
                const on = i === idx;
                return (
                  <div key={r.key}>
                    {header && (
                      <div className="cp-section" aria-hidden="true">{header}</div>
                    )}
                    <button
                      type="button"
                      id={`cp-${r.key}`}
                      data-i={i}
                      role="option"
                      aria-selected={on}
                      onMouseMove={() => setIdx(i)}
                      onClick={() => pick(r)}
                      className="cp-row"
                      data-on={on ? "1" : undefined}
                      style={{ ...(r.active ? { boxShadow: "inset 2px 0 0 var(--acc)" } : undefined) }}
                    >
                      <Icon name={r.icon} size={17} fill={on} />
                      <span className="flex-1 truncate text-left">{r.label}</span>
                      {r.hint && <span className="cp-hint">{r.hint}</span>}
                      {on && <kbd className="cp-kbd">enter</kbd>}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* rodapé de dicas */}
            <div className="cp-foot" style={{ borderColor: "var(--line)" }}>
              <span><kbd className="cp-kbd">↑↓</kbd> mover</span>
              <span><kbd className="cp-kbd">enter</kbd> abrir</span>
              <span><kbd className="cp-kbd">esc</kbd> fechar</span>
              <span className="ml-auto">{brand} no seu controle</span>
            </div>
          </Glass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
