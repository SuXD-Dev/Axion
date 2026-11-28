"use client";
/**
 * AxionAI v1.0 — identidade do assistente nas mãos de quem usa:
 *  · axName — como a IA se chama (padrão "Axion"; vai pro system prompt e pro site);
 *  · youName — como a IA chama VOCÊ ("Boa noite, suxd");
 *  · instructions — instruções personalizadas, valendo pra toda conversa (o axiond
 *    injeta no system prompt de cada mensagem).
 * Fica no localStorage; snapshot CACHEADO (o useSyncExternalStore compara com Object.is —
 * objeto novo a cada leitura = loop de render). Trocou numa aba, outra aba acompanha —
 * e logou em outro aparelho, o blob de sync (lib/sync/cloud.ts) espalha pra todos.
 */
import { queueCloudPush } from "@/lib/sync/cloud";

export const PERSONA_KEY = "ax_persona";
export const PERSONA_EVENT = "ax-persona-change";

export interface Persona {
  /** nome do assistente ("" = Axion) */
  axName: string;
  /** como o usuário quer ser chamado ("" = pelo login) */
  youName: string;
  /** instruções personalizadas ("" = nada) */
  instructions: string;
}

export const DEFAULT_PERSONA: Persona = { axName: "", youName: "", instructions: "" };

let cached: Persona | null = null;

export function loadPersona(): Persona {
  if (cached) return cached;
  let p: Persona = { ...DEFAULT_PERSONA };
  try {
    const j = JSON.parse(localStorage.getItem(PERSONA_KEY) || "{}") as Record<string, unknown>;
    const s = (v: unknown, cap: number) => (typeof v === "string" ? v.slice(0, cap) : "");
    p = { axName: s(j.axName, 24), youName: s(j.youName, 24), instructions: s(j.instructions, 2000) };
  } catch {
    /* armazenamento bloqueado: fica no padrão */
  }
  cached = p;
  return p;
}

export function savePersona(p: Persona): void {
  const clean: Persona = {
    axName: (p.axName || "").slice(0, 24),
    youName: (p.youName || "").slice(0, 24),
    instructions: (p.instructions || "").slice(0, 2000),
  };
  cached = clean;
  try {
    localStorage.setItem(PERSONA_KEY, JSON.stringify(clean));
    window.dispatchEvent(new Event(PERSONA_EVENT));
    queueCloudPush();
  } catch {
    /* storage cheio/bloqueado: vale nesta sessão */
  }
}

/** nome final do assistente ("Axion" se vazio) e do usuário ("" = pelo login) */
export function personaNames(): { assistant: string; user: string } {
  const p = loadPersona();
  return { assistant: p.axName.trim() || "Axion", user: p.youName.trim() };
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === PERSONA_KEY || e.key === null) cached = null;
  });
}
