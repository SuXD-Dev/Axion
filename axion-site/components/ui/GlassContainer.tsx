"use client";
/**
 * GlassEffectContainer — a versão web do GlassEffectContainer do Liquid Glass
 * (iOS 26): UMA luz pra TODOS os vidros do grupo. O ponteiro se move → o container
 * reparte a mesma luz (em coordenadas locais) entre todo .glass descendente, então
 * os vidros "fundem" no mesmo brilho — a luz cruza eles como um só objeto, e o
 * toque pressionado acende o grupo inteiro. Sem re-render do React: só DOM.
 */
import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

export function GlassEffectContainer({
  className = "",
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (cx: number, cy: number, press: boolean) => {
      el.querySelectorAll<HTMLElement>(".glass").forEach((g) => {
        const b = g.getBoundingClientRect();
        if (!b.width && !b.height) return;
        g.style.setProperty("--gx", `${Math.round(cx - b.left)}px`);
        g.style.setProperty("--gy", `${Math.round(cy - b.top)}px`);
        g.setAttribute("data-spec", "2");
        g.setAttribute("data-press", press ? "1" : "0");
      });
    };
    const move = (e: PointerEvent) => {
      if (raf.current) return;
      const { clientX: x, clientY: y } = e;
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        apply(x, y, false);
      });
    };
    const down = (e: PointerEvent) => apply(e.clientX, e.clientY, true);
    const clear = () =>
      el.querySelectorAll<HTMLElement>(".glass").forEach((g) => g.setAttribute("data-spec", "0"));
    const up = () =>
      el.querySelectorAll<HTMLElement>(".glass").forEach((g) => g.setAttribute("data-press", "0"));
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", clear);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointerleave", clear);
      cancelAnimationFrame(raf.current);
    };
  }, []);

  return (
    <div ref={ref} className={`glass-group ${className}`} style={style}>
      {children}
    </div>
  );
}
