"use client";
/**
 * Modo Gemini — gradiente azul de verdade, estrela (gradiente azul→violeta) e a
 * saudação que MUDA toda vez que a tela abre (como no Gemini: "É só chamar").
 */
import { useEffect, useState } from "react";

const LINES = [
  "É só chamar",
  "Olá, como posso ajudar?",
  "O que vamos criar hoje?",
  "Pergunta qualquer coisa",
  "Bora trabalhar?",
  "Estou aqui",
];

export function GeminiGreeting({ name }: { name?: string }) {
  const [line, setLine] = useState(LINES[0]);
  useEffect(() => {
    const n = Math.floor(Math.random() * LINES.length);
    setLine(name ? `${LINES[n]}, ${name}` : LINES[n]);
  }, [name]);
  return (
    <section className="greet gemini-greet px-1 pb-6 pt-[7vh] text-center" aria-labelledby="greet-title">
      <div className="gemini-orb mx-auto" aria-hidden="true">
        <svg viewBox="0 0 120 120" width="112" height="112">
          <defs>
            <linearGradient id="gstar" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#a8c7fa" />
              <stop offset=".55" stopColor="#4da3ff" />
              <stop offset="1" stopColor="#b48fff" />
            </linearGradient>
          </defs>
          <path d="M60 6c4 26 10 34 30 40-20 6-26 14-30 40-4-26-10-34-30-40 20-6 26-14 30-40z" fill="url(#gstar)" />
          <circle cx="60" cy="60" r="8" fill="#fff" opacity=".9" />
        </svg>
      </div>
      <h1 id="greet-title" className="t-display text-grad mt-4">{line}</h1>
      <p className="t-body-lg mx-auto mb-7 mt-2" style={{ color: "var(--mut)" }}>
        O modo Gemini do Axion: fundo azul, resposta direta e a estrela que brilha.
      </p>
    </section>
  );
}
