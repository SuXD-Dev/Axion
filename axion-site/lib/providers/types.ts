/**
 * Contrato do gateway de provedores (implementado no axiond, v0.11).
 * A chave de API NUNCA passa por aqui: o servidor guarda (providers.json, modo 0600) e
 * só devolve uma dica mascarada (`keyHint`). O que vai para o servidor é a chave no
 * corpo do PUT /api/providers; o que volta é `hasKey` + `keyHint`.
 */
export type ProviderKind = "openai" | "anthropic" | "gemini";

export interface ModelCaps {
  vision: boolean;
  tools: boolean;
  streaming: boolean;
  reasoning: boolean;
}

export interface ModelInfo {
  id: string;
  /** nome curto para a interface (senão, o próprio id) */
  label?: string;
  /** janela de contexto em tokens (quando o provedor informa) */
  ctx?: number;
  caps: ModelCaps;
  fav?: boolean;
  /** último teste de conexão com este modelo */
  tested?: "ok" | "fail" | null;
}

export interface Provider {
  id: string;
  /** id do preset ("nim", "openai"…) ou null se for customizado */
  preset: string | null;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  enabled: boolean;
  hasKey: boolean;
  /** chave mascarada, ex.: "sk-…7f2a" — nunca a chave */
  keyHint: string;
  models: ModelInfo[];
}

export interface Preset {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  /** página onde a pessoa cria a chave */
  keyUrl: string;
  docUrl: string;
  keyNote: string;
  /** como o provedor liga/desliga raciocínio (ver o gateway no axiond) */
  think: string;
}

/**
 * "local" (axiond) · "auto" (o padrão da tarefa, em routing) · "provedor/modelo"
 */
export type ModelRef = "local" | "auto" | string;

/**
 * Modelo por tarefa (roteamento no axiond). v0.15: `vision` escolhe quem extrai paleta
 * de wallpapers; `fallback` é o ref de reserva — o modelo da tarefa falhou → UMA
 * tentativa nele (preset LOL: Hydrogen deu erro → Gemini Flash assume).
 */
export interface Routing {
  chat: string;
  code: string;
  research: string;
  vision: string;
  fallback: string;
}

export interface ProvidersState {
  presets: Preset[];
  providers: Provider[];
  routing: Routing;
}

export interface ProviderInput {
  id?: string;
  preset?: string | null;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  enabled?: boolean;
  /** só no cadastro/troca; nunca é devolvida pelo servidor */
  apiKey?: string;
}

export interface TestResult {
  ok: boolean;
  ms: number;
  error?: string;
  reply?: string;
}

export const NO_CAPS: ModelCaps = { vision: false, tools: false, streaming: false, reasoning: false };
/** até probar o contrário, um modelo de chat faz stream (SSE é o padrão do gateway) */
export const BASE_CAPS: ModelCaps = { vision: false, tools: false, streaming: true, reasoning: false };

/**
 * nome curto de um modelo: "zai/glm-5.3-flash" → "glm-5.3-flash".
 * Prefixos de família ficam (gpt-, o3-, claude-, glm-…); só o nome do provedor sai.
 */
export function shortModel(ref: string): string {
  const id = ref.includes("/") ? ref.slice(ref.indexOf("/") + 1) : ref;
  return id.length > 34 ? `…${id.slice(-33)}` : id;
}

export function findModel(state: ProvidersState | null, ref: string): { provider: Provider; model: ModelInfo } | null {
  if (!state || !ref || ref === "local" || ref === "auto") return null;
  const i = ref.indexOf("/");
  if (i < 0) return null;
  const provider = state.providers.find((p) => p.id === ref.slice(0, i));
  const model = provider?.models.find((m) => m.id === ref.slice(i + 1));
  return provider && model ? { provider, model } : null;
}

/** capacidades do modelo que vai responder agora (null = modelo local) */
export function capsFor(state: ProvidersState | null, ref: string, mode: "chat" | "code"): ModelCaps | null {
  if (ref === "local") return null;
  const r = ref === "auto" ? state?.routing[mode === "code" ? "code" : "chat"] : ref;
  if (!r || r === "local") return null;
  return findModel(state, r)?.model.caps ?? null;
}

export function upsert(list: Provider[], p: Provider): Provider[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return [...list, p];
  const cp = list.slice();
  cp[i] = p;
  return cp;
}

/** junta modelos descobertos com os que já existiam (favoritos/caps editados não se perdem) */
export function mergeModels(old: ModelInfo[], found: ModelInfo[]): ModelInfo[] {
  const out = found.map((m) => {
    const prev = old.find((o) => o.id === m.id);
    return prev ? { ...m, fav: prev.fav, tested: prev.tested, label: prev.label ?? m.label, caps: { ...m.caps, ...prev.caps } } : m;
  });
  for (const o of old) if (!found.some((m) => m.id === o.id)) out.push(o);
  return out;
}
