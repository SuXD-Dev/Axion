"use client";

/**
 * AtomLogo — SVG desenhado NA MÃO, animado de verdade:
 *  · 3 órbitas com electrons que giram (CSS)
 *  · núcleo pulsando
 *  · MOTION BLUR: cada electron deixa um rastro (trail) que some — 2 cópias com
 *    blur/opacity decrescente atrasadas no tempo.
 *  · o logo inteiro tem um float suave.
 * `spin` desliga a rotação, o pulso e o rastro (usos pequenos: header, avatar das
 * respostas — ali animação de repintura por mensagem custa caro no streaming).
 *
 * As cores são as da PALETA ativa (var(--c-*)): o átomo muda de cor com o tema e
 * continua sendo o Axion — a forma, as 3 órbitas e o núcleo claro são a identidade.
 */
import { useId } from "react";

export function AtomLogo({
  size = 28,
  glow = true,
  spin = true,
  className,
}: {
  size?: number;
  glow?: boolean;
  spin?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const core = `${uid}core`;
  const blur1 = `${uid}b1`;
  const blur2 = `${uid}b2`;

  /** paleta do átomo: primária nos anéis, texto como brilho, secundária/acento nos electrons */
  const orbit = { stroke: "var(--c-primary)" };
  const deep = "color-mix(in oklab, var(--c-primary), var(--c-bg2) 62%)";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={[spin ? "ax-floaty" : "", className].filter(Boolean).join(" ")}
    >
      <defs>
        <radialGradient id={core} cx="50%" cy="42%" r="65%">
          <stop offset="0%" style={{ stopColor: "var(--c-text)" }} />
          <stop offset="45%" style={{ stopColor: "var(--c-primary)" }} />
          <stop offset="100%" style={{ stopColor: deep }} />
        </radialGradient>
        {/* motion blur real: gaussian nas cópias do rastro */}
        <filter id={blur1} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="1.1" />
        </filter>
        <filter id={blur2} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {/* órbitas */}
      <g fill="none" strokeWidth={3.4} strokeLinecap="round" opacity={0.9}>
        <ellipse cx="32" cy="32" rx="26" ry="11" style={orbit} />
        <ellipse cx="32" cy="32" rx="26" ry="11" transform="rotate(60 32 32)" style={orbit} />
        <ellipse cx="32" cy="32" rx="26" ry="11" transform="rotate(120 32 32)" style={orbit} />
      </g>

      {/* núcleo pulsando */}
      <circle
        cx="32"
        cy="32"
        r="7"
        fill={`url(#${core})`}
        className={spin ? "ax-core-pulse" : undefined}
      />

      {/* electron A — órbita de 0° */}
      <g className={spin ? "ax-orbit-a" : undefined} style={{ transformOrigin: "32px 32px" }}>
        {spin && (
          <>
            <circle cx="58" cy="32" r="3.4" opacity={0.22} filter={`url(#${blur2})`} className="ax-trail-lag2" style={{ fill: "var(--c-primary)" }} />
            <circle cx="58" cy="32" r="3.4" opacity={0.5} filter={`url(#${blur1})`} className="ax-trail-lag1" style={{ fill: "var(--c-secondary)" }} />
          </>
        )}
        <circle cx="58" cy="32" r="3.1" style={{ fill: "var(--c-text)" }} />
      </g>
      {/* electron B — órbita de 60°, sentido contrário */}
      <g className={spin ? "ax-orbit-b" : undefined} style={{ transformOrigin: "32px 32px" }}>
        {spin && (
          <>
            <circle cx="19" cy="9.5" r="3.4" opacity={0.22} filter={`url(#${blur2})`} className="ax-trail-lag2" style={{ fill: "var(--c-secondary)" }} />
            <circle cx="19" cy="9.5" r="3.4" opacity={0.5} filter={`url(#${blur1})`} className="ax-trail-lag1" style={{ fill: "color-mix(in srgb, var(--c-secondary) 60%, var(--c-primary))" }} />
          </>
        )}
        <circle cx="19" cy="9.5" r="3.1" style={{ fill: "color-mix(in srgb, var(--c-text) 84%, var(--c-secondary))" }} />
      </g>
      {/* electron C — órbita de 120° */}
      <g className={spin ? "ax-orbit-c" : undefined} style={{ transformOrigin: "32px 32px" }}>
        {spin && (
          <>
            <circle cx="19" cy="54.5" r="3.4" opacity={0.22} filter={`url(#${blur2})`} className="ax-trail-lag2" style={{ fill: "var(--c-primary)" }} />
            <circle cx="19" cy="54.5" r="3.4" opacity={0.5} filter={`url(#${blur1})`} className="ax-trail-lag1" style={{ fill: "var(--c-accent)" }} />
          </>
        )}
        <circle cx="19" cy="54.5" r="3.1" style={{ fill: "var(--c-secondary)" }} />
      </g>
    </svg>
  );
}
