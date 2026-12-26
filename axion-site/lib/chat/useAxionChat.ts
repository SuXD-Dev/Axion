"use client";
/**
 * Estado e lógica do chat — extraído do antigo app/page.tsx (comportamento, textos e
 * endpoints idênticos) para a UI ficar em componentes pequenos.
 *
 * Eventos do servidor v0.11 (opcionais: um axiond antigo simplesmente não os manda):
 *   reasoning → raciocínio do modelo, guardado À PARTE do texto da resposta
 *   sources   → fontes que a resposta realmente usou (card de citações)
 *   usage     → tokens e tempo da rodada
 *   model     → quem respondeu (local ou provedor)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_A2UI_MSG } from "@/lib/a2ui";
import { api, sse, clearToken, getToken, setToken, type Sess } from "@/lib/api";
import { loadPersona, personaNames } from "@/lib/persona";
import { pullCloud, queueCloudPush } from "@/lib/sync/cloud";

/**
 * Mensagem de papel user injetada pelo HARNESS (máquina) — não é fala do usuário.
 * Prefixos do axiond (v1.1): saída de terminal, skill carregada, resumo de
 * compactação e busca web de sessões legadas. ATENÇÃO: o prefixo do terminal NÃO
 * tem ']' depois de "TERMINAL" — o daemon grava "[SAÍDA DO TERMINAL — rodou em …".
 */
export function isHarness(content: string): boolean {
  return (
    content.startsWith("[SAÍDA DO TERMINAL") ||
    content.startsWith("[SKILL CARREGADO") ||
    content.startsWith("[RESUMO DA CONVERSA") ||
    content.startsWith("[RESULTADO DA BUSCA WEB")
  );
}

/** v1.0.2: o axiond marca as injeções com harness:true — filtra por campo E por prefixo. */
export function isHarnessMsg(m: Msg): boolean {
  return m.role === "user" && (m.harness === true || isHarness(m.content));
}

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}
export interface Usage {
  prompt?: number;
  generated?: number;
  ms?: number;
}
export interface Msg {
  role: string;
  content: string;
  done?: boolean;
  /** raciocínio interno — nunca entra no texto da resposta */
  reasoning?: string;
  sources?: Source[];
  usage?: Usage;
  model?: string;
  /** v1.0.2 do axiond: injeção do HARNESS (não é fala do usuário) */
  harness?: boolean;
}
export type TLine = { cls: "t-cmd" | "t-out" | "t-err" | "t-ok" | "t-sys"; text?: string };
export type ChatMode = "chat" | "code" | "lol";
export interface Health {
  ok: boolean;
  busy?: boolean;
  model?: string;
  quant?: string;
  threads?: number;
  version?: string;
  engine?: string;
  /** v0.16: "Linux aarch64" etc — escolhe a logo do OS no modo Work */
  os?: string;
}
export interface SessionRow {
  id: string;
  title: string;
  mode?: string;
}
export interface Memory {
  id: number;
  text: string;
  ts: number;
}
/** checking = validando o token salvo · open = portão de login · ok = dentro */
export type Auth = "checking" | "open" | "ok";

interface Ev {
  type: string;
  text?: string;
  cmd?: string;
  out?: string;
  err?: string;
  code?: number | null;
  cwd?: string;
  why?: string;
  blocked?: string;
  hits?: string[];
  results?: { title?: string; url?: string; snippet?: string }[];
  state?: string;
  q?: string;
  db?: string;
  message?: string;
  commands?: string[];
  id?: string;
  stage?: string;
  n?: number;
  prompt?: number;
  generated?: number;
  ms?: number;
  model?: string;
}

export interface GenPrefs {
  temp: number;
  maxTok: number;
  auto: boolean;
  /** "auto" (padrão por tarefa), "local" ou "provedor/modelo" */
  model: string;
  web: boolean;
  think: boolean;
  /** V1.0: NoThinking — modo avançado que responde SEM raciocínio (força think:false) */
  noThink: boolean;
  /** v1.1: nível de raciocínio unificado (Low/Medium/High) — o daemon traduz por provedor */
  effort: "low" | "medium" | "high";
}
const GEN_KEY = "ax_gen";
export const GEN_DEFAULT: GenPrefs = { temp: 0.7, maxTok: 1024, auto: false, model: "auto", web: true, think: false, noThink: false, effort: "medium" };

/** preferências de geração salvas (caem no padrão campo a campo se estiverem inválidas) */
function loadGen(): GenPrefs {
  try {
    const j = (JSON.parse(localStorage.getItem(GEN_KEY) || "{}") || {}) as Record<string, unknown>;
    const num = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === "number" && v >= lo && v <= hi ? v : d;
    return {
      temp: num(j.temp, 0, 1.2, GEN_DEFAULT.temp),
      maxTok: Math.round(num(j.maxTok, 128, 2048, GEN_DEFAULT.maxTok) / 64) * 64,
      auto: j.auto === true,
      model: typeof j.model === "string" && j.model ? j.model : "auto",
      web: j.web !== false,
      think: j.think === true,
      noThink: j.noThink === true,
      effort: j.effort === "low" || j.effort === "high" ? j.effort : "medium",
    };
  } catch {
    return { ...GEN_DEFAULT };
  }
}

const TLOG_INTRO: TLine = {
  cls: "t-sys",
  text: "logs do modo Code — comandos só rodam com sua aprovação. quer um bash LIVRE? abre a aba /term",
};

const isSrc = (r: unknown): r is Source => {
  const o = r as { url?: unknown; title?: unknown };
  return Boolean(o && typeof o.url === "string" && /^https?:\/\//.test(o.url));
};

/** roda depois de o React pintar (a lista ainda vai crescer com o estado novo) */
const afterPaint = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

export function useAxionChat() {
  const [auth, setAuth] = useState<Auth>("checking");
  const [key, setKey] = useState<string | null>(null);
  const [whoami, setWhoami] = useState("");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sid, setSid] = useState<string | null>(null);
  const [mode, setMode] = useState<ChatMode>("chat");
  const [streaming, setStreaming] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [errBubble, setErrBubble] = useState<string | null>(null);
  const [termOpen, setTermOpen] = useState(false);
  const [tlog, setTlog] = useState<TLine[]>([TLOG_INTRO]);
  const [pending, setPending] = useState<{ id: string; commands: string[] } | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [memOpen, setMemOpen] = useState(false);
  const [memList, setMemList] = useState<Memory[]>([]);
  const [memSearch, setMemSearch] = useState("");
  const [searchHint, setSearchHint] = useState<string | null>(null);
  const [gen, setGenState] = useState<GenPrefs>(GEN_DEFAULT);
  const [cwd, setCwd] = useState("~");
  const [greet, setGreet] = useState(true);
  /** mensagem para leitores de tela ("Resposta concluída") */
  const [announce, setAnnounce] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const keyRef = useRef<string | null>(null);
  keyRef.current = key;
  const chatRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef(0);

  const showToast = useCallback((m: string) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const scrollDown = useCallback((force = false) => {
    const c = chatRef.current;
    if (!c) return;
    if (force || c.scrollHeight - c.scrollTop - c.clientHeight < 160) c.scrollTop = c.scrollHeight;
  }, []);

  // v1.2 → v1.3: o fundo (KurageField, o mar de águas-vivas) escuta: modo
  // code/Work acorda o mar e fortalece o raio do clique. Evento custom = desacoplado.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("axion-workmode", { detail: mode }));
  }, [mode]);

  // ---- boot: token salvo + preferências de geração ----
  useEffect(() => {
    setGenState(loadGen());
    const t = getToken();
    if (!t) {
      setAuth("open");
      return;
    }
    api<{ me?: { name: string } | null; enabled: boolean }>("/api/me")
      .then((j) => {
        if (!j.enabled) {
          clearToken(); // o servidor passou a rodar aberto (sem usuários)
          setAuth("open");
          return;
        }
        setKey(t);
        setWhoami(j.me?.name || "");
        setAuth("ok");
        void pullCloud(); // 1ª carga já logado: traz as prefs da conta (silencioso)
      })
      .catch(() => {
        clearToken(); // token velho/expirado — pede login de novo
        setAuth("open");
      });
  }, []);

  const setGen = useCallback((patch: Partial<GenPrefs>) => {
    setGenState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(GEN_KEY, JSON.stringify(next));
        queueCloudPush();
      } catch {
        /* sem armazenamento: vale nesta sessão */
      }
      return next;
    });
  }, []);

  // ---- health ----
  useEffect(() => {
    if (!key) return;
    const h = () =>
      api<Health>("/api/health")
        .then(setHealth)
        .catch(() => setHealth(null));
    h();
    const iv = setInterval(h, 12000);
    return () => clearInterval(iv);
  }, [key]);

  // ---- sessões ----
  const loadSessions = useCallback(async () => {
    if (!key) return;
    try {
      setSessions(await api("/api/sessions"));
    } catch {
      /* offline */
    }
  }, [key]);
  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  // ---- memórias ----
  const loadMems = useCallback(async () => {
    if (!key) return;
    try {
      setMemList(await api("/api/memories"));
    } catch {
      /* offline */
    }
  }, [key]);
  useEffect(() => {
    if (memOpen) void loadMems();
  }, [memOpen, loadMems]);

  const delMem = useCallback(
    async (id: number) => {
      await api("/api/memories", { method: "DELETE", body: JSON.stringify({ id }) }).catch(() => {});
      void loadMems();
    },
    [loadMems],
  );

  const addMem = useCallback(
    async (text: string) => {
      await api("/api/memories", { method: "POST", body: JSON.stringify({ text }) }).catch(() => {});
      void loadMems();
      showToast("memória guardada ✓");
    },
    [loadMems, showToast],
  );

  const openSession = useCallback(
    async (id: string) => {
      if (streaming) return showToast("espere a resposta terminar");
      try {
        const s: Sess = await api("/api/session?id=" + id);
        setSid(s.id);
        setCwd(s.cwd);
        setMode((s.mode as ChatMode) || "chat");
        setGreet(!(s.messages && s.messages.some((m) => m.role === "user" && !isHarness(m.content))));
        // mensagens do HARNESS não viram bolha: saída de terminal (o axiond grava
        // "[SAÍDA DO TERMINAL — rodou em …" — SEM o ']' que o filtro antigo exigia
        // e nunca casava), skill carregada, resumo de compactação e busca web legada.
        setMsgs(s.messages?.filter((m) => !isHarnessMsg(m)) || []);
        if (s.pending?.commands) setPending(s.pending);
        afterPaint(() => scrollDown(true));
      } catch (e) {
        showToast((e as Error).message);
      }
    },
    [streaming, showToast, scrollDown],
  );

  // ---- SSE ----
  /** acrescenta texto na última resposta (ou abre uma nova) */
  const appendToLast = useCallback((field: "content" | "reasoning", text: string) => {
    setMsgs((ms) => {
      const i = ms.length - 1;
      const last = i >= 0 ? ms[i] : undefined;
      const can = Boolean(last && last.role === "assistant" && (field === "reasoning" || !last.done));
      if (can && last) {
        const cp = ms.slice();
        cp[i] = { ...last, [field === "content" ? "content" : "reasoning"]: (last[field] ?? "") + text };
        return cp;
      }
      return [...ms, { role: "assistant", content: "", ...(field === "reasoning" ? { reasoning: text } : { content: text }) }];
    });
  }, []);

  /** AxionAI v1.0: apaga N caracteres do fim da última resposta (a IA "rabisca" e corrige) */
  const eraseFromLast = useCallback((n: number) => {
    setMsgs((ms) => {
      const i = ms.length - 1;
      const last = i >= 0 ? ms[i] : undefined;
      if (!last || last.role !== "assistant") return ms;
      const cur = last.content ?? "";
      if (!cur) return ms;
      const cp = ms.slice();
      cp[i] = { ...last, content: cur.slice(0, Math.max(0, cur.length - n)) };
      return cp;
    });
  }, []);

  /** marca a última resposta (imutável: as linhas da lista são memoizadas por identidade) */
  const tagLast = useCallback((patch: Partial<Msg>) => {
    setMsgs((ms) => {
      const i = ms.length - 1;
      const last = i >= 0 ? ms[i] : undefined;
      if (last && last.role === "assistant") {
        const cp = ms.slice();
        cp[i] = { ...last, ...patch };
        return cp;
      }
      return [...ms, { role: "assistant", content: "", ...patch }];
    });
  }, []);

  const handleEv = useCallback(
    (e: Ev) => {
      switch (e.type) {
        case "delta":
          appendToLast("content", e.text || "");
          scrollDown();
          break;
        case "erase":
          // AxionAI v1.0 (NoThinking): a IA apagou o que escreveu — a bolha apaga na hora
          eraseFromLast(e.n || 0);
          break;
        case "reasoning":
          appendToLast("reasoning", e.text || "");
          break;
        case "stats":
          tagLast({ done: true });
          break;
        case "sources":
          tagLast({ sources: (e.results || []).filter(isSrc).map((r) => ({ title: r.title || r.url, url: r.url, snippet: r.snippet })) });
          break;
        case "usage":
          tagLast({ usage: { prompt: e.prompt, generated: e.generated, ms: e.ms } });
          break;
        case "model":
          if (e.model) tagLast({ model: e.model });
          break;
        case "cmd":
          setTermOpen(true);
          setTlog((tl) => [...tl, { cls: "t-cmd", text: e.cmd || "" }]);
          if (e.blocked) setTlog((tl) => [...tl, { cls: "t-sys", text: "🛡 bloqueado por segurança: " + (e.why || "") }]);
          else {
            if (e.cwd) {
              setCwd(e.cwd);
              setTlog((tl) => [...tl, { cls: "t-ok", text: "cwd → " + e.cwd }]);
            }
            if (e.out?.trim()) setTlog((tl) => [...tl, { cls: "t-out", text: e.out }]);
            if (e.err?.trim()) setTlog((tl) => [...tl, { cls: "t-err", text: e.err }]);
            if (e.code !== null && e.code !== undefined && !e.out?.trim() && !e.err?.trim())
              setTlog((tl) => [...tl, { cls: "t-sys", text: "(sem saída) exit=" + e.code }]);
          }
          break;
        case "approval":
          setTermOpen(true);
          setPending({ id: e.id || "", commands: e.commands || [] });
          setTlog((tl) => [...tl, { cls: "t-sys", text: "aguardando sua aprovação…" }]);
          break;
        case "denied":
          setTlog((tl) => [...tl, { cls: "t-sys", text: "comandos negados: " + (e.commands || []).join(" · ") }]);
          break;
        case "memory":
          if (e.hits?.length)
            setTlog((tl) => [...tl, { cls: "t-sys", text: "🧠 memórias usadas: " + (e.hits || []).join(" · ").slice(0, 160) }]);
          break;
        case "search":
          if (e.state === "buscando") {
            setSearchHint("🔎 buscando na web: " + (e.q || ""));
            setTlog((tl) => [...tl, { cls: "t-sys", text: "🔎 busca web: " + (e.q || "") }]);
          } else {
            setSearchHint(null);
            const n = e.results?.length || 0;
            setTlog((tl) => [...tl, { cls: "t-sys", text: "🔎 busca web: " + (n ? n + " resultados" : "nada (sem internet?)") }]);
            if (n)
              setTlog((tl) => [
                ...tl,
                {
                  cls: "t-out",
                  text: (e.results || []).map((r) => "· " + (r.title || "").slice(0, 70) + "\n  " + (r.url || "")).join("\n"),
                },
              ]);
          }
          break;
        case "pipeline":
          // v0.15: quem faz o quê no pipeline (SearchThinking/SearchMessage/fallback)
          if (e.stage === "search-thinking")
            setTlog((tl) => [...tl, { cls: "t-sys", text: "🧠 SearchThinking (consulta): " + (e.model || "") }]);
          else if (e.stage === "search-message")
            setTlog((tl) => [...tl, { cls: "t-sys", text: "💬 SearchMessage (síntese): " + (e.model || "") }]);
          else if (e.stage === "fallback")
            setTlog((tl) => [...tl, { cls: "t-sys", text: "↩️ modelo principal falhou — reserva assumindo: " + (e.model || "") }]);
          break;
        case "reset":
          // guarda anti-dump do servidor: a resposta virou listagem de busca — limpa e refaz
          tagLast({ content: "", reasoning: "" });
          break;
        case "error":
          setErrBubble("⚠ " + (e.message || "erro"));
          showToast(e.message || "erro");
          break;
      }
    },
    [appendToLast, eraseFromLast, tagLast, scrollDown, showToast],
  );

  const turn = useCallback(
    async (url: string, payload: Record<string, unknown>) => {
      const k = keyRef.current;
      if (streaming || !k) return;
      setStreaming(true);
      setPending(null);
      setErrBubble(null);
      abortRef.current = new AbortController();
      let failed = false;
      try {
        await sse(url, payload, k, handleEv, abortRef.current.signal);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          failed = true;
          setErrBubble("⚠ " + (err as Error).message);
          showToast((err as Error).message);
        } else setTlog((tl) => [...tl, { cls: "t-sys", text: "streaming abortado" }]);
      } finally {
        setStreaming(false);
        setMsgs((ms) => {
          const i = ms.length - 1;
          if (i < 0 || ms[i].role !== "assistant" || ms[i].done) return ms;
          const cp = ms.slice();
          cp[i] = { ...ms[i], done: true };
          return cp;
        });
        if (!failed) setAnnounce("Resposta concluída");
        scrollDown(true);
        void loadSessions();
      }
    },
    [streaming, handleEv, showToast, loadSessions, scrollDown],
  );

  const send = useCallback(
    async (text?: string) => {
      const content = (text !== undefined ? text : input).trim();
      if (!content || streaming) return;
      let id = sid;
      if (!id) {
        try {
          const s: Sess = await api("/api/session", { method: "POST", body: "{}" });
          id = s.id;
          setSid(s.id);
          setCwd(s.cwd);
        } catch (e) {
          return showToast((e as Error).message);
        }
      }
      if (text === undefined) setInput("");
      setGreet(false);
      setAnnounce("");
      setMsgs((ms) => [...ms, { role: "user", content }]);
      await turn("/api/chat", {
        session_id: id,
        content,
        mode,
        temp: gen.temp,
        effort: gen.effort,
        max_tokens: gen.maxTok,
        auto: gen.auto,
        model: gen.model,
        web: gen.web,
        // NoThinking ativo (V1.0) manda no modo de força: NENHUM toggle reativa o think
        think: gen.noThink ? false : gen.think,
        // AxionAI v1.0: identidade escolhida em Ajustes → Geral
        persona: {
          assistant: personaNames().assistant,
          user: personaNames().user,
          instructions: loadPersona().instructions,
        },
      });
    },
    [input, streaming, sid, mode, gen, turn, showToast],
  );

  const demoCard = useCallback(() => {
    if (streaming) return showToast("espere a resposta terminar");
    setGreet(false);
    setMsgs((ms) => [
      ...ms,
      { role: "user", content: "mostre um card interativo A2UI (enquete)" },
      { role: "assistant", content: DEMO_A2UI_MSG, done: true },
    ]);
  }, [streaming, showToast]);

  /** ação de um card A2UI vira mensagem do usuário (o modelo recebe e responde) */
  const sendCardAction = useCallback(
    (name: string, ctx: Record<string, unknown>) => {
      const parts = Object.entries(ctx)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v ?? "")}`)
        .filter((s) => !s.endsWith(": ") && s.split(": ").slice(1).join(": ") !== "undefined");
      void send(`Resposta ao card (${name}) → ${parts.join(" · ") || "(sem campos)"}`);
    },
    [send],
  );

  const approve = useCallback(
    async (ok: boolean) => {
      const p = pending;
      setPending(null);
      if (!p || !sid) return;
      setTlog((tl) => [...tl, { cls: "t-sys", text: ok ? "aprovado — executando…" : "negado — o Axion foi avisado" }]);
      await turn("/api/step", { session_id: sid, cmd_id: p.id, approved: ok, auto: gen.auto });
    },
    [pending, sid, gen.auto, turn],
  );

  const stopGen = useCallback(async () => {
    abortRef.current?.abort();
    try {
      await api("/api/stop", { method: "POST", body: JSON.stringify({ session_id: sid }) });
    } catch {
      /* já caiu */
    }
  }, [sid]);

  const newChat = useCallback(async () => {
    try {
      const s: Sess = await api("/api/session", { method: "POST", body: "{}" });
      setSid(s.id);
      setCwd(s.cwd);
      setMsgs([]);
      setGreet(true);
      void loadSessions();
      afterPaint(() => scrollDown(true));
    } catch (e) {
      showToast((e as Error).message);
    }
  }, [loadSessions, showToast, scrollDown]);

  /** a confirmação é inline na lista (nada de confirm() nativo) */
  const delSession = useCallback(
    async (id: string) => {
      await api("/api/session?id=" + id, { method: "DELETE" }).catch(() => {});
      if (id === sid) {
        setSid(null);
        setMsgs([]);
        setGreet(true);
      }
      void loadSessions();
    },
    [sid, loadSessions],
  );

  /** login feito no portão: guarda o token e entra */
  const unlock = useCallback(
    async (tok: string, user: string) => {
      setToken(tok);
      setKey(tok);
      setWhoami(user);
      setAuth("ok");
      showToast("bem-vindo, " + user + " 🔓");
      void pullCloud(); // acabou de entrar: prefs da conta (wallpaper, paleta, cursor…) chegam junto
    },
    [showToast],
  );

  /** sair: revoga o token no servidor e limpa o navegador */
  const logout = useCallback(async () => {
    await api("/api/logout", { method: "POST" }).catch(() => null);
    clearToken();
    setKey(null);
    setWhoami("");
    setAuth("open");
    showToast("sessão encerrada");
  }, [showToast]);

  return {
    auth, key, whoami, unlock, logout,
    sessions, sid, openSession, newChat, delSession,
    mode, setMode, streaming, msgs, input, setInput,
    toast, showToast, errBubble, announce,
    termOpen, setTermOpen, tlog, setTlog, pending, approve, stopGen,
    health, cwd, greet, searchHint,
    gen, setGen, send, demoCard, sendCardAction,
    memOpen, setMemOpen, memList, memSearch, setMemSearch, delMem, addMem,
    chatRef, scrollDown,
  };
}

export type Chat = ReturnType<typeof useAxionChat>;
