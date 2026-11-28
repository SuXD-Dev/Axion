"use client";

/**
 * Icon — Material Symbols Rounded (Google Fonts), servido LOCAL
 * (public/fonts/MaterialSymbolsRounded.woff2 — funciona offline/na LAN).
 * Nome do ícone: https://fonts.google.com/metadata/icons (Material Symbols).
 */
export function Icon({
  name,
  size = 20,
  fill = false,
  weight = 500,
  className = "",
  style,
  title,
}: {
  name: string;
  size?: number;
  fill?: boolean;
  weight?: number;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}) {
  return (
    <span
      className={`msr ${className}`}
      style={{
        fontSize: size,
        fontVariationSettings: `'FILL' ${fill ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${size}`,
        ...style,
      }}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      aria-label={title}
    >
      {name}
    </span>
  );
}
