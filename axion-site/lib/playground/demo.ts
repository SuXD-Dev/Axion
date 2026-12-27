"use client";

/**
 * Motor DEMO do Playground — responde sozinho, sem servidor e sem chave.
 *
 * NÃO é o modelo real: é uma base de conhecimento curada sobre o próprio Axion
 * (fatos do repositório) com casamento por palavras-chave e streaming simulado
 * (typewriter). O objetivo é deixar o visitante sentir a interface do Axion
 * antes de instalar o axiond de verdade.
 */

export interface DemoEntry {
  /** palavras-chave (minúsculas) que disparam a resposta */
  keys: string[];
  answer: string;
  /** sugestões de seguimento exibidas sob a resposta */
  follow?: string[];
}

const ENTRIES: DemoEntry[] = [
  {
    keys: ["oi", "olá", "ola", "bom dia", "boa tarde", "boa noite", "hey", "hello", "tudo bem"],
    answer:
      "Oi! Eu sou o **Axion** — ou melhor, uma *prévia* dele 😄\n\nAqui no Playground nada sai do seu aparelho: esta é uma demonstração com respostas gravadas. O Axion de verdade é um **axiond** (daemon em C++17 + llama.cpp) rodando *no seu próprio dispositivo* — celular, PC ou qualquer Linux.\n\nPergunte sobre instalação, privacidade, o modo agente, o Kurage… ou ligue o modo **Sua chave** pra conversar com uma IA real usando a sua própria API key.",
    follow: ["Como instalo no Termux?", "Roda no Windows?", "O que é o Kurage?"],
  },
  {
    keys: ["o que é", "que projeto", "sobre o axion", "explain", "o que faz", "funcionalidades", "features", "recursos"],
    answer:
      "O **Axion** é uma IA pessoal que roda 100% no seu dispositivo. As peças:\n\n- **axiond** — daemon C++17 sobre llama.cpp: serve o site *e* a API no mesmo origin, com SSE.\n- **Site** — Next.js 15 + React 19 + Tailwind 4, exportado como estático (quem serve é o próprio axiond, sem Node em produção).\n- **axion-companion** — cliente Android nativo em Kotlin (Liquid Glass, Monet, SSE).\n- **AxionCode (CLI)** — o mesmo cérebro pelo terminal.\n\nTudo open source no repositório [SuXD-Dev/Axion](https://github.com/SuXD-Dev/Axion).",
    follow: ["Como instalo no Termux?", "E a privacidade?", "O que é o modo agente?"],
  },
  {
    keys: ["termux", "android", "celular", "instalar", "instalação", "cold", "como rodo no celular"],
    answer:
      "No **Termux** (Android) é um comando:\n\n```bash\nbash COLD.sh\n```\n\nO COLD.sh resolve tudo: dependências, build do llama.cpp (aarch64), compilação do axiond e o primeiro usuário (`--add-user seu-nome`). O site compilado sai em `out/` e o próprio axiond serve ele — abra `http://localhost:8080` no navegador do celular e pronto.\n\nNo desktop Linux/WSL-alikes existe o `install.sh`. E no Windows é tudo **nativo**, sem WSL.",
    follow: ["Roda no Windows?", "O que é o modo agente?", "E a privacidade?"],
  },
  {
    keys: ["windows", "wsl", "nativo", "conpty", "microsoft"],
    answer:
      "Roda, e **sem WSL** — o axiond compila nativamente no Windows desde a v1.2.2:\n\n- camada `_WIN32` própria: Winsock2 no lugar de POSIX sockets, threads do Windows, `LoadLibrary` no lugar de `dlopen`;\n- terminal agente via **ConPTY** (o mesmo canal do Windows Terminal);\n- existe até CI no GitHub Actions (`windows-native-build.yml`) que builda e publica o binário + DLLs a cada release.\n\nMSVC ou clang-cl, você escolhe. O exe nasce em `bin/Release` com as DLLs do ggml ao lado.",
    follow: ["Como instalo no Termux?", "O que é o modo agente?", "Quem criou o Axion?"],
  },
  {
    keys: ["privacidade", "nuvem", "cloud", "offline", "dado", "seguro", "servidor externo"],
    answer:
      "A ideia central: **seus dados não saem do aparelho**.\n\n- O modelo roda local (llama.cpp) — sem nuvem, sem telemetria.\n- Conversas, memórias e paletas ficam no seu dispositivo.\n- Se você *quiser* um modelo maior, o gateway de provedores guarda a chave **no servidor local** (`providers.json`, modo 0600) e nunca devolve a chave — só uma dica mascarada (`sk-…7f2a`).\n\nNeste Playground vale o mesmo espírito: no modo Demo nada é enviado; no modo **Sua chave** a key fica no `localStorage` do seu navegador e vai direto ao provedor que você escolher.",
    follow: ["Como funciona o gateway de provedores?", "Roda no Windows?", "O que é o Kurage?"],
  },
  {
    keys: ["provedor", "provider", "api key", "chave", "openrouter", "groq", "openai", "gemini", "gateway"],
    answer:
      "O **gateway de provedores** (axiond v0.11+) aceita OpenAI, Anthropic, Gemini e qualquer endpoint compatível com OpenAI. O roteamento é por tarefa: `chat`, `code`, `research`, `vision` e um `fallback` — o modelo pequeno local cuida do dia a dia, o grande entra só quando vale a pena.\n\nAqui no Playground você usa a versão *browser* disso no modo **Sua chave**: escolhe o provedor (OpenRouter, Groq, OpenAI, Gemini ou URL customizada), cola a key e conversa. A chave **não vai pra nenhum servidor do Axion** — o navegador fala direto com o provedor.",
    follow: ["E a privacidade?", "Quem criou o Axion?", "O que é o Kurage?"],
  },
  {
    keys: ["kurage", "água-viva", "aguas-vivas", "medusa", "jellyfish", "ascii", "fundo"],
    answer:
      "O **Kurage** (くらげ = água-viva em japonês) é o fundo vivo do Axion: um oceano de medusas desenhadas **glifo a glifo** em canvas 2D — sino, tentáculos, pulso de nado, cada uma com fase e profundidade próprias.\n\nA cor vem da paleta ativa (o tema muda, o mar muda) e o **toque/click dispara um raio** com onda de choque que empurra as medusas. No modo agente o mar *acorda*: pulsos mais rápidos e fagulhas extras. No modo calmo, vira um quadro estático (respeita `prefers-reduced-motion`).\n\n…deve ter umas nadando atrás deste chat agora 😉",
    follow: ["O que é o modo agente?", "O que são os cards A2UI?", "Roda no Windows?"],
  },
  {
    keys: ["agente", "agent", "terminal", "work", "comando", "bash", "modo code"],
    answer:
      "O **modo agente (Work)** transforma o chat em um operador de terminal: o modelo propõe **comandos reais**, você **aprova** cada um num card (fila de aprovação v1.3.2) e o axiond executa num PTY de verdade — no Windows via ConPTY.\n\nO feed aparece no chat com o log de código (`CodeLog`), e o modelo lê a saída pra decidir o próximo passo. É o espírito de um Claude Code local, rodando no *seu* aparelho, com o modelo que você quiser (local ou do gateway).",
    follow: ["O que são os cards A2UI?", "Como instalo no Termux?", "E a privacidade?"],
  },
  {
    keys: ["a2ui", "card", "cartão", "surface", "google", "enquete"],
    answer:
      "**A2UI** é o protocolo de UI generativa da Google que o Axion adotou (v1.0): o modelo descreve superfícies interativas — enquetes, formulários, escolhas — em um formato compacto (`createSurface` com `components` + `dataModel`), e o site renderiza como **cards de verdade** dentro do chat.\n\nA resposta do card volta como mensagem do usuário (`escolha: …`) e entra no fluxo da conversa. Dá pra experimentar com o chip de demo dentro do app completo.",
    follow: ["O que é o modo agente?", "O que é o Kurage?", "Quem criou o Axion?"],
  },
  {
    keys: ["companion", "app", "apk", "kotlin", "aplicativo"],
    answer:
      "O **axion-companion** é o cliente Android nativo (Kotlin): Liquid Glass com 6 eras de design, cores Monet geradas do wallpaper, chat via SSE e ligação direta no axiond da rede.\n\nO site que você está vendo também funciona no navegador do celular — o axiond serve tudo no mesmo origin, sem CORS na prática.",
    follow: ["Como instalo no Termux?", "O que é o Kurage?", "Roda no Windows?"],
  },
  {
    keys: ["quem criou", "autor", "criador", "quem fez", "suxd", "deven"],
    answer:
      "O Axion é um projeto open source do **DevEn-SuXD** ([@SuXD-Dev](https://github.com/SuXD-Dev)) — desenvolvido *num Galaxy A57 com Termux*, ou seja: o projeto prova a própria tese (uma IA pessoal de verdade cabe no seu bolso).\n\nRepositório: [github.com/SuXD-Dev/Axion](https://github.com/SuXD-Dev/Axion) — estrelas, issues e PRs são muito bem-vindos ⭐",
    follow: ["O que é o Axion?", "Como instalo no Termux?", "Roda no Windows?"],
  },
  {
    keys: ["demo", "real", "mentira", "falso", "simulado", "modelo real", "verdade"],
    answer:
      "Justo perguntar! Aqui é **demo**: respostas gravadas sobre o próprio projeto, com efeito de digitação. Nenhum modelo roda nesta página.\n\nPra conversar de verdade você tem dois caminhos:\n\n1. **Instalar o Axion** (`bash COLD.sh` no Termux) e rodar um modelo local (llama.cpp);\n2. Usar o modo **Sua chave** aqui mesmo: uma API key sua + provedor compatível com OpenAI = conversa real, direto do navegador.",
    follow: ["Como instalo no Termux?", "Como funciona o gateway de provedores?", "O que é o Axion?"],
  },
];

const FALLBACK =
  "Boa pergunta — mas esta é a **demo**, respostas gravadas 😉 Sobre o que eu *consigo* falar aqui: o que é o Axion, instalação (Termux/Windows/Linux), privacidade, modo agente, Kurage, cards A2UI, gateway de provedores e o app companion.\n\nE se quiser conversa de verdade, é só ativar o modo **Sua chave** e colar uma API key compatível com OpenAI — ela fica só no seu navegador.";

const GREETING =
  "Oi! Eu sou o **Axion** em modo demo — nada sai do seu navegador aqui.\n\nPergunta qualquer coisa sobre o projeto (instalação, privacidade, agente, Kurage…) ou liga o modo **Sua chave** pra conversar com uma IA real usando a sua API key.";

export const DEMO_GREETING = GREETING;

export function demoAnswer(prompt: string): { text: string; follow?: string[] } {
  const p = prompt.toLowerCase();
  let best: DemoEntry | null = null;
  let bestScore = 0;
  for (const e of ENTRIES) {
    let score = 0;
    for (const k of e.keys) if (p.includes(k)) score += k.length;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  if (best) return { text: best.answer, follow: best.follow };
  return { text: FALLBACK };
}

/** sleep simples (typewriter) */
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** streaming simulado: cospe a resposta em pedaços, como um modelo faria */
export async function* demoStream(prompt: string, signal?: AbortSignal): AsyncGenerator<string> {
  const { text } = demoAnswer(prompt);
  const tokens = text.match(/\s*\S+|\s+/g) ?? [text];
  for (const t of tokens) {
    if (signal?.aborted) return;
    await sleep(t.includes("\n") ? 26 : 9 + Math.random() * 22);
    yield t;
  }
}
