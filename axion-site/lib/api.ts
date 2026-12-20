"use client";

/** Cliente da API do Axion (axiond, C++) — login user/pass + token Bearer + SSE. */

/**
 * Base da API: o axiond (C++) serve o site E a API no MESMO origin (qualquer
 * porta que ele estiver escutando). Sem CORS na prática.
 */
export const API: string = "";

const TOKEN_KEY = "ax_tok";

export const getToken = (): string =>
  typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) || "" : "";
export const setToken = (t: string) => {
  try {
    localStorage.setItem(TOKEN_KEY, t);
  } catch {
    /* sem armazenamento: vale nesta sessão */
  }
};
export const clearToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* sem armazenamento */
  }
};

export interface Sess {
  id: string;
  cwd: string;
  mode?: string;
  messages?: Msg[];
  pending?: { id: string; commands: string[] };
}
export interface Msg {
  role: string;
  content: string;
  /** v1.0.2 do axiond: mensagem injetada pelo HARNESS (não é fala do usuário) */
  harness?: boolean;
}

export async function api<T = unknown>(
  url: string,
  opts: RequestInit & { key?: string } = {}
): Promise<T> {
  const { key, ...rest } = opts;
  const headers = new Headers(rest.headers);
  headers.set("Content-Type", "application/json");
  // auth em TODA chamada: token de sessão (emitido no /api/login) via Bearer;
  // key explícita tem precedência (chamadas pré-login)
  const tok = key || getToken();
  if (tok) headers.set("Authorization", "Bearer " + tok);
  const r = await fetch(API + url, { ...rest, headers });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}) as { error?: string });
    throw new Error(j.error || "HTTP " + r.status);
  }
  return r.json() as Promise<T>;
}

/** POST com corpo BRUTO (bytes do arquivo) — usado pelo upload de wallpaper (v0.15). */
export async function apiUpload<T = unknown>(url: string, body: Blob | ArrayBuffer, filename: string): Promise<T> {
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "X-Filename": filename,
  });
  const tok = getToken();
  if (tok) headers.set("Authorization", "Bearer " + tok);
  const r = await fetch(API + url, { method: "POST", body, headers });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}) as { error?: string });
    throw new Error(j.error || "HTTP " + r.status);
  }
  return r.json() as Promise<T>;
}

/** POST /api/login — troca usuário+senha por um token de sessão (30 dias). */export async function login(
  user: string,
  pass: string
): Promise<{ token: string; user: string; limit_s?: number }> {
  const r = await fetch(API + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user, pass }),
  });
  const j = (await r.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    user?: string;
    limit_s?: number;
  };
  if (!r.ok || !j.token) throw new Error(j.error || "HTTP " + r.status);
  return { token: j.token, user: j.user || user, limit_s: j.limit_s };
}

export async function sse(
  url: string,
  payload: Record<string, unknown>,
  token: string,
  onEv: (e: { type: string } & Record<string, unknown>) => void,
  signal?: AbortSignal
) {
  const r = await fetch(API + url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}) as { error?: string });
    throw new Error(j.error || "HTTP " + r.status);
  }
  const rd = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const f = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (f.startsWith("data: ")) {
        try {
          onEv(JSON.parse(f.slice(6)));
        } catch {
          /* evento inválido: ignora */
        }
      }
    }
  }
}
