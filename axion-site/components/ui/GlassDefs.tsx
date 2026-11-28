"use client";
/**
 * <GlassDefs/> — o único lugar onde os filtros SVG de refração existem.
 * Deve ser renderizado uma vez, dentro do <ThemeProvider>.
 *
 * Cada filtro, sobre o conteúdo que está ATRÁS da superfície (SourceGraphic do
 * backdrop-filter):
 *   1. desloca as bordas para dentro conforme o mapa  → "bent" (refração nítida)
 *      · dispersão > 0 (vidro na mão): split RGB — cada canal desloca com escala
 *        diferente (técnica da samasante/liquid-glass) e volta por feBlend screen
 *   2. desfoca o resultado                           → "soft"
 *   3. mistura: borda nítida (máscara = canal B) + miolo desfocado (resto)
 *   4. ressatura um pouco (o mesmo efeito do saturate() do nível "high")
 */
import { useEffect, useSyncExternalStore } from "react";
import { getGlassFilters, subscribeGlassFilters } from "@/lib/glass/registry";
import type { GlassMap } from "@/lib/glass/displacement";
import { GLASS_CHANGE_EVENT, probeDone, runGlassProbe } from "@/lib/glass/watchdog";

const RIM_MASK = "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 0"; // alfa = canal B do mapa
const CORE_MASK = "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 -1 0 1"; // alfa = 1 − B

let probeStarted = false;

/** abre do mapa até "bent" — com ou sem dispersão cromática (split RGB) */
function BentNodes({ f }: { f: GlassMap }) {
  if (f.disp > 0.01 && f.scale > 0.5) {
    const d = f.disp;
    return (
      <>
        <feImage href={f.url} x="0" y="0" width={f.width} height={f.height} preserveAspectRatio="none" result="map" />
        {/* isola cada canal do SourceGraphic e desloca com escala própria */}
        <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="srcR" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="srcG" />
        <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="srcB" />
        <feDisplacementMap in="srcR" in2="map" scale={f.scale * (1 + d)} xChannelSelector="R" yChannelSelector="G" result="bR" />
        <feDisplacementMap in="srcG" in2="map" scale={f.scale} xChannelSelector="R" yChannelSelector="G" result="bG" />
        <feDisplacementMap in="srcB" in2="map" scale={f.scale * Math.max(0, 1 - d)} xChannelSelector="R" yChannelSelector="G" result="bB" />
        <feBlend in="bR" in2="bG" mode="screen" result="rg" />
        <feBlend in="rg" in2="bB" mode="screen" result="bent" />
      </>
    );
  }
  return (
    <>
      <feImage href={f.url} x="0" y="0" width={f.width} height={f.height} preserveAspectRatio="none" result="map" />
      <feDisplacementMap in="SourceGraphic" in2="map" scale={f.scale} xChannelSelector="R" yChannelSelector="G" result="bent" />
    </>
  );
}

export function GlassDefs() {
  const filters = useSyncExternalStore(subscribeGlassFilters, getGlassFilters, getGlassFilters);

  // Primeira refração neste aparelho: mede o ritmo com o fundo mudando sob o vidro e
  // rebaixa o nível automático se ele cair. Acontece uma vez (o resultado fica salvo);
  // "testar de novo" em Ajustes apaga a lembrança, e a próxima refração mede de novo.
  useEffect(() => {
    if (!filters.length || probeStarted || probeDone()) return;
    probeStarted = true;
    void runGlassProbe();
  }, [filters.length]);

  useEffect(() => {
    const again = () => {
      if (getGlassFilters().length && !probeDone()) {
        probeStarted = true;
        void runGlassProbe();
      }
    };
    window.addEventListener(GLASS_CHANGE_EVENT, again);
    return () => window.removeEventListener(GLASS_CHANGE_EVENT, again);
  }, []);

  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "fixed", top: 0, left: 0, pointerEvents: "none" }}>
      <defs>
        {filters.map((f) => (
          <filter
            key={f.id}
            id={f.id}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={f.width}
            height={f.height}
            colorInterpolationFilters="sRGB"
          >
            <BentNodes f={f} />
            <feGaussianBlur in="bent" stdDeviation={f.blur / 2} result="soft" />
            <feColorMatrix in="map" type="matrix" values={RIM_MASK} result="rimmask" />
            <feColorMatrix in="map" type="matrix" values={CORE_MASK} result="coremask" />
            <feComposite in="bent" in2="rimmask" operator="in" result="rim" />
            <feComposite in="soft" in2="coremask" operator="in" result="core" />
            <feComposite in="rim" in2="core" operator="over" result="mixed" />
            <feColorMatrix in="mixed" type="saturate" values="1.4" />
          </filter>
        ))}
      </defs>
    </svg>
  );
}

/** Evento disparado quando o vigia rebaixa (ou o usuário restaura) o vidro automático. */
export const GLASS_WATCHDOG_EVENT = GLASS_CHANGE_EVENT;
