"use client";

import type { ReactNode } from "react";

/** Switch (role="switch") — o visual está em .switch no globals.css. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** nome acessível (o texto visível costuma estar ao lado, no <Field>) */
  label: string;
  disabled?: boolean;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span />
    </label>
  );
}

/** Linha de opção: rótulo + dica à esquerda, controle à direita. */
export function Field({
  label,
  hint,
  danger,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** aviso de risco (auto-aprovar comandos) */
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="opt-row">
      <div className="min-w-0">
        <div className="t-body" style={{ color: "var(--text)" }}>
          {label}
          {danger && (
            <span className="ml-1.5" style={{ color: "var(--red)" }} aria-label="atenção">
              ⚠
            </span>
          )}
        </div>
        {hint && (
          <div className="t-xs mt-0.5" style={{ color: "var(--faint)" }}>
            {hint}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}
