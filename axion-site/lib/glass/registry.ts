/**
 * Registro dos filtros de refração em uso (um por tamanho de superfície).
 * O <svg> com os <filter> é renderizado UMA vez por <GlassDefs/>, e as superfícies
 * só apontam `backdrop-filter: url(#id)` — nada de SVG duplicado por componente.
 */
import { makeDisplacementMap, type GlassMap } from "./displacement";

const filters = new Map<string, GlassMap>();
const listeners = new Set<() => void>();
let snapshot: GlassMap[] = [];

function emit() {
  snapshot = [...filters.values()];
  for (const l of listeners) l();
}

export function subscribeGlassFilters(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGlassFilters(): GlassMap[] {
  return snapshot;
}

/** parâmetros do vidro NA MÃO (AxionAI v1.0) — entram no cache key do filtro */
export interface GlassAdvParams {
  refract: number;
  depth: boolean;
  disp: number;
}

/** Filtro de refração deste tamanho. O mapa é gerado uma única vez e fica em cache. */
export function ensureGlassFilter(
  w: number,
  h: number,
  radius: number,
  blur: number,
  adv: GlassAdvParams = { refract: 1, depth: true, disp: 0 },
): GlassMap | null {
  const key =
    `${Math.round(w)}x${Math.round(h)}r${Math.round(radius)}b${Math.round(blur)}` +
    `s${adv.refract.toFixed(2)}${adv.depth ? "d" : "n"}p${adv.disp.toFixed(2)}`;
  const hit = filters.get(key);
  if (hit) return hit;
  const map = makeDisplacementMap(w, h, radius, blur, adv.refract, adv.depth);
  if (!map) return null;
  map.id = `ax-glass-${key}`;
  map.disp = adv.disp;
  filters.set(key, map);
  emit();
  return map;
}

export function clearGlassFilters(): void {
  filters.clear();
  emit();
}
