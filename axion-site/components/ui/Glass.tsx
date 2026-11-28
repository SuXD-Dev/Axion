"use client";
/**
 * <Glass> — superfície de vidro reutilizável (ver o bloco VIDRO em globals.css).
 *
 *   <Glass refract radius={26}> … </Glass>              vidro com refração nas bordas
 *   <Glass as="header" radius={0}> … </Glass>           top bar
 *   <Glass refract={false}> … </Glass>                  só desfoque + brilho
 *
 * O nível real (flat/high/ultra) vem do tema; o componente só pede o recurso. Se o
 * aparelho não dá conta, ele cai sozinho no nível de baixo — quem usa não precisa saber.
 * v0.16 (AxionAI): vidro NA MÃO — os sliders dos Ajustes entram como --glass-blur-man
 * no <html>; o var inline aqui usa o manual se existir e cai no padrão se não.
 */
import { createElement, useEffect, useRef, type CSSProperties, type HTMLAttributes } from "react";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { ensureGlassFilter, clearGlassFilters, type GlassAdvParams } from "@/lib/glass/registry";
import { GLASS_ADV_EVENT } from "@/lib/theme/glassAdv";

/** Acima disso o filtro SVG de refração fica caro em celular → fica só o desfoque. */
export const REFRACT_MAX_AREA = 64_000;

type Tag = "div" | "header" | "footer" | "section" | "nav" | "aside";

export interface GlassProps extends Omit<HTMLAttributes<HTMLElement>, "onPointerMove" | "onPointerLeave" | "onPointerDown"> {
  as?: Tag;
  /** refração SVG nas bordas (nível ultra). Reserve para chrome pequeno e parado. */
  refract?: boolean;
  radius?: number;
  /** espessura do anel especular (px) */
  rim?: number;
  /** raio do desfoque (px) */
  blur?: number;
  /** brilho que segue o ponteiro (no toque, acende onde tocou) */
  specular?: boolean;
}

export function Glass({
  as = "div",
  refract = false,
  radius = 20,
  rim = 12,
  blur = 16,
  specular = true,
  className = "",
  style,
  children,
  ...rest
}: GlassProps) {
  const ref = useRef<HTMLElement>(null);
  const tier = useTheme().glass;
  useGlassRefraction(ref, refract && tier === "ultra", radius, blur);
  useGlassSpecular(ref, specular);

  const vars = {
    "--radius": `${radius}px`,
    "--rim": `${rim}px`,
    // vidro na mão: --glass-blur-man (no <html>) vence; sem ele, o blur do componente
    "--glass-blur": `var(--glass-blur-man, ${blur}px)`,
    ...style,
  } as CSSProperties;

  return createElement(as, { ref, className: `glass ${className}`, style: vars, ...rest }, children);
}

/** lê os parâmetros do vidro na mão do próprio elemento (resolve os vars na hora) */
function readAdv(el: HTMLElement, blurFallback: number): GlassAdvParams & { blur: number } {
  const cs = getComputedStyle(el);
  const f = (name: string, d: number) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? v : d;
  };
  return {
    blur: f("--glass-blur", blurFallback),
    refract: f("--ax-refract", 1),
    depth: f("--ax-depth", 1) > 0.5,
    disp: f("--ax-disp", 0),
  };
}

/**
 * Refração: mede a superfície, gera (uma vez por tamanho) o mapa de deslocamento e aponta
 * `backdrop-filter` para o filtro SVG. Enquanto o tamanho está mudando (animação de
 * abertura, rotação da tela) a superfície fica só no desfoque — o mapa entra 110 ms
 * depois de ela parar, então nenhum frame de animação paga pelo filtro.
 * v0.16: mudou o vidro na mão (slider) → o filtro re-aplica (novo cache key → novo mapa).
 */
function useGlassRefraction(ref: React.RefObject<HTMLElement | null>, enabled: boolean, radius: number, blur: number) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let timer = 0;
    const apply = () => {
      const { width, height } = el.getBoundingClientRect();
      el.removeAttribute("data-refract");
      if (width * height > REFRACT_MAX_AREA) return;
      const adv = readAdv(el, blur);
      const map = ensureGlassFilter(width, height, radius, adv.blur, {
        refract: adv.refract,
        depth: adv.depth,
        disp: adv.disp,
      });
      if (!map) return;
      el.style.setProperty("--glass-bf", `url(#${map.id})`);
      el.setAttribute("data-refract", "1");
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(apply, 110);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    const onAdv = () => {
      clearGlassFilters();   // os filtros antigos saem do registro; os novos nascem do slider
      schedule();
    };
    window.addEventListener(GLASS_ADV_EVENT, onAdv);
    schedule();
    return () => {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener(GLASS_ADV_EVENT, onAdv);
      el.removeAttribute("data-refract");
    };
  }, [ref, enabled, radius, blur]);
}

/**
 * Especular: `--gx`/`--gy` dizem onde está a luz. Sem ponteiro, a luz fica no canto
 * superior esquerdo (luz de cima). Escreve direto no DOM — nenhum re-render do React.
 */
function useGlassSpecular(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const paint = () => {
      raf = 0;
      el.style.setProperty("--gx", `${Math.round(x)}px`);
      el.style.setProperty("--gy", `${Math.round(y)}px`);
    };
    const move = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      x = e.clientX - b.left;
      y = e.clientY - b.top;
      // toque: luz CONTÍNUA acompanhando o dedo (data-spec=2 acende mais forte)
      el.setAttribute("data-spec", e.pointerType === "touch" ? "2" : "1");
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      el.setAttribute("data-spec", "0");
    };
    const down = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      x = e.clientX - b.left;
      y = e.clientY - b.top;
      el.setAttribute("data-press", "1");   // o .interactive() do Liquid Glass
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const up = () => el.setAttribute("data-press", "0");
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointercancel", leave);
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointercancel", leave);
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
    };
  }, [ref, enabled]);
}
