"use client";
/**
 * Efeito LOL — quando o modo LOL está ativo: emojis de risada sobem do rodapé
 * (bem sutis, ~26% de opacidade) e o fundo ganha um leve balanço de matiz.
 * Barato: poucos elementos, transform/opacity só (GPU), 30 fps, pausa fora
 * de foco. Sem lib — é um punhado de divs animados.
 */
import { useEffect, useRef } from "react";

const EMOJIS = ["😂", "🤣", "😆", "😹", "😄"];

export function LolFx({ on }: { on: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!on) return;
    const host = hostRef.current;
    if (!host) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const spawned = new Set<HTMLElement>();
    let n = 0;
    const iv = window.setInterval(() => {
      if (document.hidden || spawned.size >= 9) return;
      const el = document.createElement("span");
      el.textContent = EMOJIS[n++ % EMOJIS.length];
      el.className = "lol-emo";
      // sobe de uma posição aleatória do rodapé
      el.style.left = `${8 + Math.random() * 84}%`;
      el.style.fontSize = `${16 + Math.random() * 16}px`;
      el.style.animationDuration = `${3.6 + Math.random() * 2.4}s`;
      host.appendChild(el);
      spawned.add(el);
      el.addEventListener("animationend", () => {
        el.remove();
        spawned.delete(el);
      });
    }, 650);

    return () => {
      window.clearInterval(iv);
      host.innerHTML = "";
    };
  }, [on]);

  if (!on) return null;
  return <div ref={hostRef} className="lol-fx" aria-hidden="true" />;
}
