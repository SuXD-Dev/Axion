"use client";
/**
 * /welcome — página pública (sem login, sem Gate, sem AxionApp): explica o que é o
 * Axion e como entrar. Serve de "cartão de visita" pra quem acabou de rodar o
 * COLD.sh no Termux. O export estático gera welcome.html e o axiond entrega direto
 * (o fallback de SPA também cai aqui). Tema vem das vars CSS do layout — o
 * anti-flash do <head> usa o que estiver no localStorage, como em todo o site.
 */
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { GlassDefs } from "@/components/ui/GlassDefs";
import { Glass } from "@/components/ui/Glass";
import { ThemeProvider } from "@/lib/theme/ThemeProvider";
import { APP_LABEL } from "@/lib/version";

const STEPS: { t: string; d: string }[] = [
  { t: "Crie seu acesso no Termux", d: "bash COLD.sh --add-user seu-nome" },
  { t: "Abra o endereço do celular", d: "http://<ip-do-celular>:<porta> neste aparelho" },
  { t: "Entre com usuário e senha", d: "os mesmos que você cadastrou no comando acima" },
  {
    t: "Configure do seu jeito",
    d: "wallpaper, paleta, cursor e modos sincronizam pra qualquer device que logar na mesma conta",
  },
];

const FEATURES: { icon: string; t: string; d: string }[] = [
  { icon: "psychology", t: "Chat com raciocínio visível", d: "acompanhe a IA pensando numa dobra separada da resposta" },
  { icon: "swap_horiz", t: "Modos Base, Coding, Search e LOL", d: "cada tarefa com o tempero certo — até o modo risada" },
  { icon: "wallpaper", t: "Wallpapers e paletas com IA", d: "a visão lê sua foto e cria uma paleta nova na hora" },
  { icon: "terminal", t: "Terminal real em /term", d: "bash de verdade em PTY, direto do navegador" },
  { icon: "pointer", t: "Cursores custom", d: "presets da casa ou seu próprio arquivo de cursor" },
  { icon: "sync", t: "Sync entre dispositivos", d: "o que configura num aparelho aparece no outro" },
];

export default function Welcome() {
  return (
    // TemaProvider local (sem Gate/AxionApp/auth): o vidro e o cursor custom funcionam
    // aqui do mesmo jeito, lendo o que já estiver no localStorage.
    <ThemeProvider>
      <GlassDefs />
      <div className="relative flex min-h-[100dvh] flex-col overflow-hidden">
        {/* fundo no espírito do shader vivo (estático e leve — é uma página de chegada) */}
        <div className="cold-bg" aria-hidden="true">
          <div className="aurora a1" />
          <div className="aurora a2" />
          <div className="aurora a3" />
          <div className="grid" />
        </div>

      <main className="relative z-10 mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-8 px-4 pb-14 pt-[max(9vh,48px)] md:px-6">
        <header className="text-center">
          <div className="mx-auto w-fit" style={{ animation: "ax-floaty 6s ease-in-out infinite" }}>
            <AtomLogo size={104} />
          </div>
          <h1 className="t-display text-grad mt-4">Bem-vindo ao Axion</h1>
          <p className="t-body-lg mx-auto mt-2 max-w-[520px]" style={{ color: "var(--mut)" }}>
            Sua IA pessoal rodando no seu próprio celular — sem nuvem de terceiros.
          </p>
        </header>

        <Glass radius={22} rim={10} blur={20} className="p-6" as="section" aria-labelledby="w-what">
          <h2 id="w-what" className="t-caps mb-2" style={{ color: "var(--faint)" }}>
            O que é
          </h2>
          <p className="t-body" style={{ color: "var(--mut)" }}>
            O Axion é um assistente que mora no SEU aparelho: o servidor é{" "}
            <b style={{ color: "var(--text)" }}>axiond, escrito em C++</b> sobre{" "}
            <b style={{ color: "var(--text)" }}>llama.cpp</b>, e a interface é este site em Next.js. Tudo roda num
            Samsung A57, dentro do Termux — sem depender de serviço de ninguém.
          </p>
        </Glass>

        <Glass radius={22} rim={10} blur={20} className="p-6" as="section" aria-labelledby="w-how">
          <h2 id="w-how" className="t-caps mb-3" style={{ color: "var(--faint)" }}>
            Como usar
          </h2>
          <ol className="flex flex-col gap-3">
            {STEPS.map((s, i) => (
              <li key={s.t} className="flex items-start gap-3">
                <span
                  className="t-num mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full font-bold"
                  style={{
                    color: "var(--acc2)",
                    border: "1px solid color-mix(in srgb, var(--c-primary) 45%, transparent)",
                    background: "color-mix(in srgb, var(--c-primary) 12%, transparent)",
                  }}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <b className="t-body" style={{ color: "var(--text)" }}>
                    {s.t}
                  </b>
                  <br />
                  <span className="t-sm break-words" style={{ color: "var(--mut)" }}>
                    {i === 0 ? <code className="rounded px-1.5 py-0.5 font-mono" style={{ background: "color-mix(in srgb, var(--c-primary) 12%, transparent)", color: "var(--acc2)" }}>{s.d}</code> : s.d}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Glass>

        <section aria-labelledby="w-feat" className="flex flex-col gap-2.5">
          <h2 id="w-feat" className="t-caps" style={{ color: "var(--faint)" }}>
            O que tem dentro
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <Glass key={f.t} radius={18} rim={8} blur={18} className="cold-hover p-4 text-left">
                <div className="flex items-center gap-2.5">
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px]"
                    style={{
                      color: "var(--acc2)",
                      background: "color-mix(in srgb, var(--c-primary) 13%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--c-primary) 30%, transparent)",
                    }}
                    aria-hidden="true"
                  >
                    <Icon name={f.icon} size={20} />
                  </span>
                  <b className="t-body" style={{ color: "var(--text)" }}>
                    {f.t}
                  </b>
                </div>
                <p className="t-sm mt-2" style={{ color: "var(--mut)" }}>
                  {f.d}
                </p>
              </Glass>
            ))}
          </div>
        </section>

        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <a href="/" className="btn btn-primary w-full sm:w-auto" style={{ minHeight: 44 }}>
            <Icon name="chat_bubble" size={18} fill />
            Entrar no Axion
          </a>
          <a href="/term" className="btn btn-ghost w-full sm:w-auto" style={{ minHeight: 44 }}>
            <Icon name="terminal" size={18} />
            Abrir o Terminal
          </a>
        </div>
      </main>

      <footer className="relative z-10 mt-auto pb-[max(18px,env(safe-area-inset-bottom))] text-center">
        <p className="t-xs" style={{ color: "var(--faint)" }}>
          Axion {APP_LABEL} · feito no celular
        </p>
      </footer>
      </div>
    </ThemeProvider>
  );
}
