"use client";
/**
 * <Segmented> — controle segmentado com o indicador que DESLIZA entre as opções
 * (layoutId compartilhado: a pílula é o mesmo elemento, animado por mola).
 * Teclado: setas, Home e End (role radiogroup).
 */
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { SPRING } from "./Sheet";

export interface SegOption<T extends string> {
  id: T;
  label: string;
  icon?: string;
  desc?: string;
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const reduce = useReducedMotion();
  const full = useTheme().prefs.motion === "full" && !reduce;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex((o) => o.id === value);
    let n = i;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % options.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + options.length) % options.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = options.length - 1;
    else return;
    e.preventDefault();
    onChange(options[n].id);
    (e.currentTarget.children[n] as HTMLElement | undefined)?.focus();
  };

  return (
    <LayoutGroup id={id}>
      <div role="radiogroup" aria-label={label} className={`seg ${className}`} onKeyDown={onKey}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              title={o.desc}
              className="seg-item"
              onClick={() => onChange(o.id)}
            >
              {on && (
                <motion.span
                  className="seg-pill"
                  layoutId={`${id}-pill`}
                  transition={full ? SPRING : { duration: 0 }}
                />
              )}
              {o.icon && <Icon name={o.icon} size={15} fill={on} />}
              {o.label}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
