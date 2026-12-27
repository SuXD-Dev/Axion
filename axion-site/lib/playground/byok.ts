"use client";

/**
 * Motor BYOK ("Sua chave") do Playground — OpenAI-compatible, 100% no navegador.
 *
 * A API key do visitante mora no localStorage deste navegador e viaja DIRETO ao
 * endpoint do provedor escolhido — não passa por nenhum servidor do Axion
 * (não existe servidor aqui: GitHub Pages é estático). Streaming via SSE do
 * /chat/completions (o mesmo contrato que o gateway do axiond fala).
 */

export type ProviderKind = "openai" | "anthropic" | "gemini";

export interface ByokPreset {
  id: string;
  name: string;
  /** base até /v1 (sem /chat/completions) */
  baseUrl: string;
  /** modelo sugerido (editável) */
  model: string;
  /** página onde o visitante cria a chave */
  keyUrl: string;
  note: string;
}

/** Provedores com CORS aberto p/ chamadas do navegador (OpenAI-compatible). */
export const PRESETS: ByokPreset[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    keyUrl: "https://openrouter.ai/settings/keys",
    note: "Centenas de modelos numa chave só — tem opção gratuita.",
  },
  {
    id: "groq",
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    keyUrl: "https://console.groq.com/keys",
    note: "Rápido e com camada gratuita generosa.",
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    keyUrl: "https://platform.openai.com/api-keys",
    note: "O original da API /v1/chat/completions.",
  },
  {
    id: "gemini",
    name: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.0-flash",
    keyUrl: "https://aistudio.google.com/apikey",
    note: "O endpoint OpenAI-compatible do Google AI Studio.",
  },
  {
    id: "custom",
    name: "Custom",
    baseUrl: "",
    model: "",
    keyUrl: "",
    note: "Qualquer serviço compatível com OpenAI (LM Studio, Ollama com /v1, vLLM…).",
  },
];

export function presetById(id: string): ByokPreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

// ---- localStorage (só o navegador do visitante) -----------------------------

const K_PROVIDER = "axpg_provider";
const kKey = (id: string) => `axpg_key_${id}`;
const kModel = (id: string) => `axpg_model_${id}`;
const kBase = (id: string) => `axpg_base_${id}`;

const ls = {
  get(k: string): string {
    try {
      return localStorage.getItem(k) || "";
    } catch {
      return "";
    }
  },
  set(k: string, v: string) {
    try {
      v ? localStorage.setItem(k, v) : localStorage.removeItem(k);
    } catch {
      /* sem storage: fica só nesta sessão */
    }
  },
};

export const loadProviderId = (): string => ls.get(K_PROVIDER) || "openrouter";
export const saveProviderId = (id: string) => ls.set(K_PROVIDER, id);
export const loadKey = (id: string) => ls.get(kKey(id));
export const saveKey = (id: string, key: string) => ls.set(kKey(id), key.trim());
export const loadModel = (id: string): string => ls.get(kModel(id)) || presetById(id).model;
export const saveModel = (id: string, m: string) => ls.set(kModel(id), m.trim());
export const loadBase = (id: string): string =>
  ls.get(kBase(id)) || (id === "custom" ? "" : presetById(id).baseUrl);
export const saveBase = (id: string, b: string) => ls.set(kBase(id), b.trim());

export function hasKey(id: string): boolean {
  return loadKey(id).length > 8;
}

/** dica mascarada estilo gateway: sk-…7f2a */
export function keyHint(key: string): string {
  if (!key) return "";
  return key.length > 12 ? `${key.slice(0, 3)}…${key.slice(-4)}` : "…";
}

// ---- chat completions com streaming -----------------------------------------

export interface ByokCfg {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ByokTurn {
  role: "user" | "assistant" | "system";
  content: string;
}

const SYSTEM =
  "Você é o Axion, uma IA pessoal open source que roda no dispositivo do usuário " +
  "(daemon C++17 + llama.cpp). Neste Playground web você é a versão de demonstração " +
  "via API key do visitante. Responda em português do Brasil, direto ao ponto, " +
  "usando Markdown quando ajudar (código em blocos ```).";

/** POST {base}/chat/completions com stream:true — cospe deltas conforme chegam. */
export async function* byokStream(
  cfg: ByokCfg,
  turns: ByokTurn[],
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const base = cfg.baseUrl.replace(/\/+$/, "");
  if (!base) throw new Error("Configure a URL base do provedor nos ajustes.");
  if (!cfg.apiKey) throw new Error("Coloque sua API key nos ajustes (ícone de chave).");
  if (!cfg.model) throw new Error("Escolha um modelo nos ajustes (ícone de chave).");

  const r = await fetch(`${base}/chat/completions`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
      // OpenRouter pede pra identificar o app (opcional, educado)
      "HTTP-Referer": typeof location !== "undefined" ? location.origin : "https://github.com/SuXD-Dev/Axion",
      "X-Title": "Axion Playground",
    },
    body: JSON.stringify({
      model: cfg.model,
      stream: true,
      messages: [{ role: "system", content: SYSTEM }, ...turns.slice(-16)],
    }),
  });

  if (!r.ok) {
    const body = await r.text().catch(() => "");
    let detail = "";
    try {
      const j = JSON.parse(body) as { error?: { message?: string } };
      detail = j.error?.message || "";
    } catch {
      detail = body.slice(0, 160);
    }
    if (r.status === 401 || r.status === 403)
      throw new Error(`Chave recusada pelo provedor (${r.status}). ${detail}`);
    if (r.status === 404)
      throw new Error(`Modelo ou endpoint não encontrado (404). Confira o nome do modelo. ${detail}`);
    if (r.status === 429) throw new Error(`Cota/limite atingido no provedor (429). ${detail}`);
    throw new Error(`Provedor respondeu ${r.status}. ${detail}`);
  }
  if (!r.body) throw new Error("Provedor não devolveu stream (sem body SSE).");

  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const j = JSON.parse(data) as {
          choices?: { delta?: { content?: string }; message?: { content?: string } }[];
        };
        const d = j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? "";
        if (d) yield d;
      } catch {
        /* fragmento partido entre chunks — segue */
      }
    }
  }
}

/** teste de conexão: GET {base}/models com a chave (mesma da conversa). */
export async function byokTest(cfg: ByokCfg): Promise<{ ok: boolean; ms: number; error?: string; models?: number }> {
  const base = cfg.baseUrl.replace(/\/+$/, "");
  const t0 = performance.now();
  try {
    const r = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) {
      const msg =
        r.status === 401 || r.status === 403
          ? "chave recusada"
          : r.status === 404
            ? "endpoint /models não existe (mas o chat pode funcionar)"
            : `HTTP ${r.status}`;
      return { ok: r.status < 500 && r.status !== 401 && r.status !== 403, ms, error: msg };
    }
    const j = (await r.json().catch(() => ({}))) as { data?: unknown[] };
    return { ok: true, ms, models: Array.isArray(j.data) ? j.data.length : undefined };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), error: (e as Error).message };
  }
}
