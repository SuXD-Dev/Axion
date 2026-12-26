"use client";
/**
 * Saudação (v1.3 Kurage) — hero de TAREFAS, no estilo do Kurage Dashboard:
 *   · sobrancelha mono com ponto pulsante: "● Boa noite, suxd";
 *   · MANCHETE que gira entre tarefas — o Axion parece um harness: "roda os testes
 *     no terminal", com a cauda em gradiente. Clica e a tarefa cai no compositor;
 *   · chips viram pills mono de barra de comando (/memória, /no terminal…);
 *   · rodapé mono: privacidade em uma linha — nada sai do aparelho.
 * A hora REAL só entra depois do mount (o build assou "Boa noite" no HTML sem
 * mismatch de hidratação).
 */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { personaNames } from "@/lib/persona";
import type { Chip } from "@/components/chat/GreetingChip";

export type { Chip };

/** Os chips clássicos continuam os mesmos (perguntas reais), só a cara mudou. */
const CHIPS: Chip[] = [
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

/** Tarefas da manchete: {pre} normal + {hi} em gradiente. A última palavra carrega. */
export const HEADLINE_TASKS: { pre: string; hi: string }[] = [
  { pre: "resume os PDFs", hi: "da pasta" },
  { pre: "escreve o relatório", hi: "da semana" },
  { pre: "monta meu ambiente", hi: "de dev" },
  { pre: "explica esse código", hi: "linha a linha" },
  { pre: "roda os testes", hi: "no terminal" },
];

export function greetWord(h: number): string {
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function Greeting({ onPick, onDemoCard }: { onPick: (c: Chip) => void; onDemoCard: () => void }) {
  const [title, setTitle] = useState("Boa noite");
  const [task, setTask] = useState(0);
  const reduce = useReducedMotion();
  const { user: youName, assistant: brand } = personaNames();

  useEffect(() => {
    setTitle(greetWord(new Date().getHours()));
  }, []);

  // gira a manchete a cada 5.5s (reduced-motion: fica na primeira)
  useEffect(() => {
    if (reduce) return;
    const iv = window.setInterval(() => setTask((t) => (t + 1) % HEADLINE_TASKS.length), 5500);
    return () => window.clearInterval(iv);
  }, [reduce]);

  const cur = HEADLINE_TASKS[task];
  const curQ = `${cur.pre} ${cur.hi}`;
  const askHeadline = () => onPick({ q: curQ, t: curQ, s: "manchete clicada" });

  return (
    <section className="greet px-1 pb-6 pt-[7vh] text-center" aria-labelledby="greet-title">
      {/* sobrancelha mono + ponto vivo */}
      <p className="k-eyebrow" aria-hidden="false">
        <span className="k-dot" aria-hidden="true" />
        {title}
        {youName && <span>, {youName}</span>}
      </p>

      {/* manchete de tarefas — o harness do Axion em uma linha */}
      <h1 id="greet-title" className="k-headline mx-auto mt-3 max-w-[760px]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.button
            key={task}
            type="button"
            onClick={askHeadline}
            className="block w-full cursor-pointer text-center"
            initial={{ opacity: 0, y: 10, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(8px)" }}
            transition={{ duration: reduce ? 0 : 0.45, ease: [0.2, 0.8, 0.2, 1] }}
            aria-label={`Usar a tarefa: ${curQ}`}
            title="clica e a tarefa cai no compositor"
          >
            {cur.pre} <span className="k-grad">{cur.hi}</span>
          </motion.button>
        </AnimatePresence>
      </h1>

      {/* chips de barra de comando — mono, com / */}
      <div className="mx-auto mt-7 flex max-w-[620px] flex-wrap justify-center gap-2">
        {CHIPS.map((c) => (
          <button
            key={c.t}
            type="button"
            className="k-chip"
            title={c.s}
            aria-label={`${c.t} — ${c.s}`}
            onClick={() => onPick(c)}
          >
            <b aria-hidden="true">/</b>
            {c.t.toLowerCase()}
          </button>
        ))}
      </div>

      {/* rodapé mono: o compromisso do Axion em uma linha */}
      <p className="k-foot mt-5">
        <span className="k-live">●</span> IA local no seu aparelho — <span className="k-live">nada sai daqui</span> · Work libera o terminal · /term é um bash livre · Memórias atravessam os chats
      </p>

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
