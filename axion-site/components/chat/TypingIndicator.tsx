"use client";
/** "Escrevendo…" — indicador de atividade (pensando / esperando / rodando ferramenta). */
import { AtomLogo } from "@/components/AtomLogo";
export function TypingIndicator({ label }: { label?: string }) {
  return (
    <div className="flex gap-3 py-2.5" role="status" aria-live="polite">
      <div className="mt-0.5 shrink-0"><AtomLogo size={32} spin /></div>
      <div className="typing">
        <svg className="typing-pen" viewBox="0 0 64 18" aria-hidden="true">
          <path className="typing-stroke" d="M2 13 C 14 3, 22 15, 34 7 S 54 4, 62 10" />
          <circle className="typing-nib" cx="62" cy="10" r="1.6" />
        </svg>
        <span className="typing-label">{label || "Escrevendo"}</span>
        <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
      </div>
    </div>
  );
}
