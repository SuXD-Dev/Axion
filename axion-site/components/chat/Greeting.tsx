"use client";
/**
 * Saudação — logo grande, título pela paleta (.text-grad) e os chips de sugestão.
 * O bloco inteiro é `.greet`: sai em parallax quando o chat rola (CSS scroll-driven).
 * O título usa a hora REAL só depois do mount: "Boa noite" é o que o build assou no
 * HTML — se o primeiro render calculasse `new Date()`, dava mismatch de hidratação
 * (React #418) sempre que a hora de abrir não fosse a hora do build.
 */
import { useEffect, useState } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { personaNames } from "@/lib/persona";

export interface Chip {
  q: string;
  t: string;
  s: string;
  /** liga o modo Code antes de enviar */
  ag?: boolean;
  icon?: string;
}

export const CHIPS: Chip[] = [
  { q: "Quem é Sócrates?", t: "Quem é Sócrates?", s: "a pergunta clássica", icon: "history_edu" },
  {
    q: "Meu nome é suxd, uso Gentoo e Mex 12 anos. Guarde isso. Depois me explique o paradoxo de Banach-Tarski em 3 frases.",
    t: "Memória",
    s: "fale algo importante — ele lembra em outro chat",
    icon: "psychology",
  },
  { q: "Mostre o que tem na pasta atual e quanta RAM livre eu tenho. Use o terminal.", t: "No terminal", s: "ls + RAM livre", ag: true, icon: "terminal" },
  { q: "Explique RoPE (rotary position embedding) de forma intuitiva e matemática.", t: "Como funciona", s: "RoPE, sem enrolação", icon: "functions" },
];

export function greetWord(h: number): string {
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function Greeting({ onPick, onDemoCard }: { onPick: (c: Chip) => void; onDemoCard: () => void }) {
  const [title, setTitle] = useState("Boa noite");
  const { user: youName, assistant: brand } = personaNames();
  useEffect(() => {
    setTitle(greetWord(new Date().getHours()));
  }, []);
  return (
    <section className="greet px-1 pb-6 pt-[6vh] text-center" aria-labelledby="greet-title">
      <div className="mx-auto w-fit" style={{ animation: "ax-floaty 6s ease-in-out infinite" }}>
        <AtomLogo size={116} />
      </div>
      <h1 id="greet-title" className="t-display text-grad mt-4">
        {title}
        {youName && <span className="font-bold" style={{ color: "var(--c-text)" }}>, {youName}</span>}
      </h1>
      <p className="t-body-lg mx-auto mb-7 mt-2" style={{ color: "var(--mut)" }}>
        {brand} é IA local no seu dispositivo — backend <b>C++/llama.cpp</b>, sem nuvem.
        <br className="hidden sm:block" />{" "}
        Modo <b>Work</b> libera o terminal pro {brand} · <b>/term</b> é um bash livre · <b>Memórias</b> atravessa os chats.
      </p>
      <div className="mx-auto grid max-w-[580px] grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
        {CHIPS.map((c, i) => (
          <button
            key={c.t}
            type="button"
            className="greet-chip"
            style={{ animation: `cold-blur-in .55s cubic-bezier(.2,.8,.2,1) ${i * 0.07}s both` }}
            onClick={() => onPick(c)}
          >
            <span className="mt-0.5 shrink-0" style={{ color: "var(--acc)" }}>
              <Icon name={c.icon || "chat_bubble"} size={21} />
            </span>
            <span>
              <b style={{ color: "var(--text)" }}>{c.t}</b>
              <br />
              {c.s}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onDemoCard}
        className="btn btn-ghost mt-3"
        title="renderiza um card A2UI de verdade (protocolo v1.0 da Google)"
      >
        <Icon name="science" size={19} />
        Card A2UI — protocolo da Google
      </button>
    </section>
  );
}
