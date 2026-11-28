"use client";
/**
 * Acesso à API de provedores do axiond. Toda operação devolve o estado já mascarado
 * (sem chave). `busy` guarda o rótulo da operação em curso, pra desabilitar o botão certo.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  mergeModels,
  upsert,
  type ModelCaps,
  type ModelInfo,
  type ProviderInput,
  type ProvidersState,
  type Provider,
  type Routing,
  type TestResult,
} from "./types";

export function useProviders(enabled: boolean) {
  const [state, setState] = useState<ProvidersState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** a primeira carga já terminou (com ou sem gateway no servidor) */
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setState(await api<ProvidersState>("/api/providers"));
    } catch {
      setState(null); // axiond antigo ou sem o gateway
    } finally {
      setLoaded(true);
    }
  }, [enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async <T>(tag: string, url: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<T> => {
      setBusy(tag);
      try {
        return await api<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  /** cria ou edita um provedor (a chave vai no corpo, só uma vez, direto ao servidor) */
  const save = useCallback(
    async (input: ProviderInput) => {
      const p = await run<Provider>(`save:${input.id ?? "new"}`, "/api/providers", "PUT", input);
      setState((s) => (s ? { ...s, providers: upsert(s.providers, p) } : s));
      return p;
    },
    [run],
  );

  const remove = useCallback(
    async (id: string) => {
      await run(`del:${id}`, `/api/providers?id=${encodeURIComponent(id)}`, "DELETE");
      setState((s) => (s ? { ...s, providers: s.providers.filter((p) => p.id !== id) } : s));
    },
    [run],
  );

  /** descoberta automática: o servidor pergunta ao provedor a lista de modelos */
  const discover = useCallback(
    async (id: string) => {
      const r = await run<{ models: ModelInfo[] }>(`disc:${id}`, "/api/providers/discover", "POST", { providerId: id });
      setState((s) =>
        s ? { ...s, providers: s.providers.map((p) => (p.id === id ? { ...p, models: mergeModels(p.models, r.models) } : p)) } : s,
      );
      return r.models;
    },
    [run],
  );

  const test = useCallback(
    (providerId: string, modelId?: string) =>
      run<TestResult>("test", "/api/providers/test", "POST", { providerId, modelId }),
    [run],
  );

  const fav = useCallback(
    async (providerId: string, modelId: string, fav: boolean) => {
      await run(`fav:${modelId}`, "/api/providers/fav", "POST", { providerId, modelId, fav });
      setState((s) =>
        s
          ? {
              ...s,
              providers: s.providers.map((p) =>
                p.id === providerId ? { ...p, models: p.models.map((m) => (m.id === modelId ? { ...m, fav } : m)) } : p,
              ),
            }
          : s,
      );
    },
    [run],
  );

  /** edição manual de um modelo (capacidades, nome curto) */
  const patchModel = useCallback(
    async (providerId: string, modelId: string, patch: { caps?: Partial<ModelCaps>; label?: string }) => {
      const p = await run<Provider>(`model:${modelId}`, "/api/providers/models", "POST", { providerId, modelId, ...patch });
      setState((s) => (s ? { ...s, providers: upsert(s.providers, p) } : s));
    },
    [run],
  );

  const setRouting = useCallback(
    async (patch: Partial<Routing>) => {
      const r = await run<Routing>("routing", "/api/providers/routing", "POST", patch);
      setState((s) => (s ? { ...s, routing: { ...s.routing, ...r } } : s));
    },
    [run],
  );

  /**
   * Preset LOL-Mode (v0.15) — um toque configura o roteamento pelos provedores grátis:
   * Base=melhor Flash do Gemini · Coding=modelo favorito do NIM · Search=Hydrogen com
   * reserva no Flash · visão=Gemini. O servidor devolve o log de cada decisão.
   */
  const lolPreset = useCallback(async () => {
    const r = await run<{ ok: boolean; routing: Routing; log: string[]; error?: string }>(
      "lol",
      "/api/providers/lol-preset",
      "POST",
      {},
    );
    if (r.ok) setState((s) => (s ? { ...s, routing: { ...s.routing, ...r.routing } } : s));
    return r;
  }, [run]);

  return { state, loaded, busy, reload: load, save, remove, discover, test, fav, patchModel, setRouting, lolPreset };
}

export type ProvidersApi = ReturnType<typeof useProviders>;
