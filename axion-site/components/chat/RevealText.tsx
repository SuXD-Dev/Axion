"use client";
/** Cada palavra nova nasce invisível, acima e borrada; desce, fica nítida e o blur some. */
import { memo } from "react";
export const RevealText = memo(function RevealText({ text, cap = 1400 }: { text: string; cap?: number }) {
  if (!text) return null;
  if (text.length > cap) return <span className="whitespace-pre-wrap break-words">{text}</span>;
  const parts = text.split(/(\s+)/);
  let i = 0;
  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((p, k) => {
        if (!p) return null;
        if (/^\s+$/.test(p)) return <span key={k}>{p}</span>;
        return <span key={k} className="rv" style={{ ["--i" as string]: i++ }}>{p}</span>;
      })}
    </span>
  );
});
