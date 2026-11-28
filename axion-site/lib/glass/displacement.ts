/**
 * Mapa de deslocamento da refração de vidro (lido por SVG feDisplacementMap).
 *
 * Cada pixel do mapa descreve o pixel de MESMA posição na superfície de vidro:
 *   R = deslocamento x · G = deslocamento y (128 = neutro) · B = fator "lente"
 *     (0 no miolo → 1 na borda), usado para misturar o miolo desfocado com a borda nítida.
 * Geometria: retângulo arredondado. Perto da borda a amostra é puxada para dentro —
 * como numa lente convexa, o conteúdo por trás parece dobrar na margem do vidro.
 */

export interface GlassMap {
  id: string;
  width: number;
  height: number;
  radius: number;
  /** deslocamento máximo (px) que o filtro aplica com canal em 0 ou 1 */
  scale: number;
  /** desvio-padrão do desfoque do miolo (px) */
  blur: number;
  /** dispersão cromática (0 = off; >0 = split RGB nas bordas) */
  disp: number;
  /** PNG do mapa, como data URL */
  url: string;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Distância com sinal até a borda de um retângulo arredondado (negativa dentro). */
export function sdfRoundRect(x: number, y: number, w: number, h: number, r: number): number {
  const qx = Math.abs(x - w / 2) - (w / 2 - r);
  const qy = Math.abs(y - h / 2) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

export function makeDisplacementMap(
  width: number,
  height: number,
  radius: number,
  blur: number,
  scaleMult = 1,
  depth = true,
): GlassMap | null {
  const w = Math.round(width);
  const h = Math.round(height);
  if (w < 8 || h < 8) return null;
  const r = Math.max(1, Math.min(radius, w / 2, h / 2));
  const lens = Math.min(18, w * 0.42, h * 0.38);                // espessura da faixa que refrata
  const maxD = (depth ? lens * 0.62 : 0) * scaleMult;           // Depth off / refração 0 = vidro plano
  const scale = maxD * 2;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const e = 0.75; // passo da normal por diferença finita

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const i = (y * w + x) * 4;
      const dist = sdfRoundRect(px, py, w, h, r);
      let dx = 0, dy = 0, band = 0;
      if (dist < 0) {
        const t = clamp01(-dist / lens);            // 1 na borda → 0 no fim da lente
        const nx = sdfRoundRect(px + e, py, w, h, r) - sdfRoundRect(px - e, py, w, h, r);
        const ny = sdfRoundRect(px, py + e, w, h, r) - sdfRoundRect(px, py - e, w, h, r);
        const len = Math.hypot(nx, ny) || 1;
        const pull = maxD * t * t * (3 - 2 * t);    // perfil suave de lente (smoothstep ao quadrado)
        dx = (-nx / len) * pull;                    // menos a normal externa = para dentro
        dy = (-ny / len) * pull;
        band = t;
      }
      d[i] = maxD ? Math.round(127.5 + (127.5 * dx) / maxD) : 127.5;
      d[i + 1] = maxD ? Math.round(127.5 + (127.5 * dy) / maxD) : 127.5;
      d[i + 2] = Math.round(255 * band);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { id: "", width: w, height: h, radius: r, scale, blur, disp: 0, url: canvas.toDataURL("image/png") };
}
