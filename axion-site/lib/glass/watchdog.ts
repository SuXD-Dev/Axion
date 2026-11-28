/**
 * Vigia de desempenho do vidro "ultra".
 * A refração SVG sai da GPU e vira trabalho a cada frame em que o fundo atrás do vidro
 * muda (rolagem, texto chegando). Não dá pra saber antes de medir. Então, UMA vez por
 * aparelho, o Axion mede: o ritmo em repouso (linha de base) e o ritmo com o fundo
 * sendo repintado sob o vidro. Se o vidro derrubar o ritmo, o nível automático vira
 * "high" (fica lembrado). "Restaurar" em Ajustes apaga a lembrança e testa de novo.
 */
export const AUTO_GLASS_KEY = "ax_glass_auto";
const PROBE_KEY = "ax_glass_probe";
export const GLASS_CHANGE_EVENT = "ax-glass-change";

export type AutoGlassOverride = "high" | "flat";

export function getAutoGlassOverride(): AutoGlassOverride | null {
  try {
    const v = localStorage.getItem(AUTO_GLASS_KEY);
    return v === "high" || v === "flat" ? v : null;
  } catch {
    return null;
  }
}

export function setAutoGlassOverride(tier: AutoGlassOverride | null): void {
  try {
    if (tier) {
      localStorage.setItem(AUTO_GLASS_KEY, tier);
    } else {
      localStorage.removeItem(AUTO_GLASS_KEY);
      localStorage.removeItem(PROBE_KEY);
    }
    window.dispatchEvent(new Event(GLASS_CHANGE_EVENT));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

let probedThisLoad = false;

/** Este aparelho já foi medido (ou já foi medido nesta carga da página)? */
export function probeDone(): boolean {
  if (probedThisLoad) return true;
  try {
    return localStorage.getItem(PROBE_KEY) === "1";
  } catch {
    return false;
  }
}

export interface FrameStats {
  frames: number;
  /** frames com mais de 28 ms */
  slow: number;
  /** duração do quadro no percentil 75 (ms) */
  p75: number;
}

/** Amostra a duração dos frames por `ms`, depois de `warmup` ms (carga inicial não conta). */
export function measureFrames(ms = 1400, warmup = 400): Promise<FrameStats> {
  return new Promise((resolve) => {
    const deltas: number[] = [];
    let last = 0;
    let start = 0;
    let raf = 0;
    let done = false;
    const finish = (s: FrameStats) => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      resolve(s);
    };
    const tick = (now: number) => {
      if (document.hidden) return finish({ frames: 0, slow: 0, p75: 0 });
      if (!start) start = now;
      else if (now - start > warmup) {
        if (last) deltas.push(now - last);
        if (now - start > warmup + ms) {
          const sorted = [...deltas].sort((a, b) => a - b);
          return finish({
            frames: deltas.length,
            slow: deltas.filter((d) => d > 28).length,
            p75: sorted.length ? sorted[Math.floor(sorted.length * 0.75)] : 0,
          });
        }
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    setTimeout(() => finish({ frames: 0, slow: 0, p75: 0 }), warmup + ms + 1500);
  });
}

/**
 * Camada quase invisível (4% de opacidade) atrás do conteúdo, movida a cada frame.
 * Força o navegador a recalcular o que está atrás de cada superfície de vidro — é o
 * mesmo trabalho de rolar o chat, sem depender de alguém rolar.
 */
function startAgitator(): () => void {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText =
    "position:fixed;inset:-24px;z-index:-4;pointer-events:none;will-change:transform;opacity:.04;" +
    "background:repeating-linear-gradient(90deg,#808080 0 14px,#fff 14px 28px,#000 28px 42px)";
  document.body.appendChild(el);
  let raf = 0;
  let i = 0;
  const tick = () => {
    i += 1;
    el.style.transform = `translate(${(i % 2) * 2}px,${i % 3}px)`;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    el.remove();
  };
}

/** Compara com a linha de base: só conta como lento se o VIDRO tiver piorado o ritmo. */
export function looksSlow(base: FrameStats, on: FrameStats): boolean {
  if (on.frames === 0) return false; // tela oculta / amostra inválida: não decide
  if (on.frames < 24) return true; // menos de ~16 fps com o vidro na tela
  return on.p75 > Math.max(26, base.p75 + 8) || on.slow / on.frames > 0.25;
}

/** Mede este aparelho. Devolve true se o vidro ultra foi rebaixado para "high". */
let probing = false;

/** Mede o aparelho. Devolve true se rebaixou o nível automático para "high". */
export async function runGlassProbe(): Promise<boolean> {
  if (probing) return false;
  probing = true;
  try {
    const base = await measureFrames(700, 400);
    const stop = startAgitator();
    const on = await measureFrames(1400, 400);
    stop();
    if (on.frames === 0) return false; // não mediu de verdade: não marca, tenta de novo na próxima carga
    probedThisLoad = true;
    try {
      localStorage.setItem(PROBE_KEY, "1");
    } catch {
      /* sem armazenamento: mede de novo na próxima carga */
    }
    const slow = looksSlow(base, on);
    if (slow) setAutoGlassOverride("high");
    return slow;
  } finally {
    probing = false;
  }
}
