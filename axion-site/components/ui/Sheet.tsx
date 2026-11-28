"use client";
/**
 * <Sheet> — folha/modal acessível. No celular sobe de baixo (arraste a alça pra fechar);
 * em telas ≥ 768 px vira diálogo centralizado. Entrada em mola (Motion), foco preso
 * dentro, Esc fecha e o foco volta pra quem abriu. O painel é vidro (.glass).
 *
 * As transformações de entrada ficam em wrappers — nunca opacity/filter em cima do
 * vidro em repouso, senão ele perde o que está atrás (vira "backdrop root").
 */
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, type PanInfo } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Glass } from "@/components/ui/Glass";
import { GlassEffectContainer } from "@/components/ui/GlassContainer";
import { useTheme } from "@/lib/theme/ThemeProvider";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** mola padrão do Axion: rápida, sem quicar */
export const SPRING = { type: "spring", stiffness: 420, damping: 36, mass: 0.85 } as const;

export function Sheet({
  open,
  onClose,
  title,
  icon,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon?: string;
  /** largo (ajustes com paletas, provedores) */
  wide?: boolean;
  children: ReactNode;
}) {
  const labelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const dragY = useMotionValue(0);
  const reduce = useReducedMotion();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const full = useTheme().prefs.motion === "full" && !reduce;

  // foco: entra no painel, fica preso dentro, e volta pra quem abriu ao fechar
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 70);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      const el = panelRef.current;
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      opener.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // arrastar a alça pra baixo fecha a folha (só no celular — a alça some ≥ 768 px)
  const onDrag = (_e: PointerEvent, info: PanInfo) => dragY.set(Math.max(0, info.offset.y));
  const onDragEnd = (_e: PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 700) {
      animate(dragY, window.innerHeight * 0.9, { duration: 0.22, ease: "easeIn" }).then(() => closeRef.current());
    } else {
      animate(dragY, 0, SPRING);
    }
  };

  return (
    <AnimatePresence onExitComplete={() => dragY.set(0)}>
      {open && (
        <motion.div key="sheet" className="fixed inset-0 z-[60]">
          <motion.div
            className="sheet-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />
          <div
            className="absolute inset-0 flex items-end justify-center md:items-center md:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeRef.current();
            }}
          >
            <motion.div
              className={`flex max-h-[88dvh] min-h-0 w-full flex-col md:max-h-[86dvh] ${wide ? "md:max-w-[800px]" : "md:max-w-[520px]"}`}
              initial={full ? { y: 72, scale: 0.97 } : { opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1, transition: full ? SPRING : { duration: 0.14 } }}
              exit={
                full
                  ? { y: 56, scale: 0.98, opacity: 0, transition: { duration: 0.18 } }
                  : { opacity: 0, transition: { duration: 0.1 } }
              }
            >
              <motion.div style={{ y: dragY }} className="flex max-h-[88dvh] min-h-0 w-full flex-col md:max-h-[86dvh]">
                  <div
                    ref={panelRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={labelId}
                    tabIndex={-1}
                    className="flex min-h-0 w-full flex-col outline-none"
                  >
                    <GlassEffectContainer className="flex min-h-0 flex-1 flex-col">
                      <Glass
                        radius={24}
                        rim={12}
                        blur={22}
                        className="flex min-h-0 flex-1 flex-col rounded-b-none md:rounded-[24px]"
                        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
                      >
                        <motion.div
                          className="sheet-grab md:hidden"
                          drag="y"
                          dragConstraints={{ top: 0, bottom: 0 }}
                          dragElastic={0}
                          dragMomentum={false}
                          onDrag={onDrag}
                          onDragEnd={onDragEnd}
                        >
                          <div className="sheet-handle" />
                        </motion.div>
                        <div className="sheet-title">
                          {icon && <Icon name={icon} size={22} />}
                          <span id={labelId} className="flex-1 truncate">
                            {title}
                          </span>
                          <button type="button" className="icon-btn" aria-label="fechar" onClick={() => closeRef.current()}>
                            <Icon name="close" size={20} />
                          </button>
                        </div>
                        <div className="sheet-body">{children}</div>
                      </Glass>
                    </GlassEffectContainer>
                  </div>
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
