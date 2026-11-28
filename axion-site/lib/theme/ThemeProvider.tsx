"use client";
/**
 * ThemeProvider — fonte única das preferências de aparência.
 * As cores chegam ao DOM por variáveis CSS na raiz (`--c-*`), então qualquer componente
 * — server ou client — pega a paleta sem receber prop nenhuma.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  applyTheme,
  glassEnv,
  loadPrefs,
  persist,
  resolveGlass,
  resolveMode,
  type FontId,
  type GlassPref,
  type GlassTier,
  type Mode,
  type ModePref,
  type MotionPref,
} from "./index";
import { DEFAULT_PREFS } from "./prefs";
import { applyCursor, CURSOR_EVENT, invalidateCursor, loadCursor } from "./cursors";
import { applyGlassAdv, GLASS_ADV_EVENT } from "./glassAdv";
import { queueCloudPush } from "@/lib/sync/cloud";
import { GLASS_CHANGE_EVENT, setAutoGlassOverride } from "../glass/watchdog";

export interface ThemePrefs {
  palette: string;
  mode: ModePref;
  font: FontId;
  glass: GlassPref;
  motion: MotionPref;
}

/** Ponto da tela de onde a troca de tema "irradia" (transição circular). */
export interface Origin {
  x: number;
  y: number;
}

interface ThemeCtx {
  prefs: ThemePrefs;
  /** modo real em uso (resolvendo "system") */
  mode: Mode;
  /** nível de vidro já resolvido para este aparelho */
  glass: GlassTier;
  setPrefs: (next: Partial<ThemePrefs>, origin?: Origin) => void;
  reset: (origin?: Origin) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

const systemLight = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefsState] = useState<ThemePrefs>(DEFAULT_PREFS);
  const [mode, setMode] = useState<Mode>(resolveMode(DEFAULT_PREFS.mode, false));
  const [glass, setGlass] = useState<GlassTier>("high");
  const prefsRef = useRef(prefs);
  const modeRef = useRef(mode);
  const mounted = useRef(false);
  prefsRef.current = prefs;
  modeRef.current = mode;

  const commit = useCallback((next: ThemePrefs, resolved: Mode, tier: GlassTier) => {
    applyTheme(next, resolved, tier);
    persist(next, tier);
    queueCloudPush();   // sync entre dispositivos: tema mudou, o blob da conta acompanha
    setPrefsState(next);
    setMode(resolved);
    setGlass(tier);
  }, []);

  // 1ª hidratação: lê o que estava salvo. As cores já estão na tela desde o script do
  // <head>; aqui só se sincroniza o estado do React com elas (sem animar nada).
  useEffect(() => {
    const stored = loadPrefs();
    const tier = resolveGlass(stored.glass, glassEnv());
    const resolved = resolveMode(stored.mode, systemLight());
    applyTheme(stored, resolved, tier);
    setPrefsState(stored);
    setMode(resolved);
    setGlass(tier);
    mounted.current = true;
  }, []);

  // Modo "sistema" e o pedido de menos transparência mudam fora do React.
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: light)");
    const rt = matchMedia("(prefers-reduced-transparency: reduce)");
    const sync = () => {
      if (!mounted.current) return;
      const p = prefsRef.current;
      commit(p, resolveMode(p.mode, mq.matches), resolveGlass(p.glass, glassEnv()));
    };
    mq.addEventListener("change", sync);
    rt.addEventListener("change", sync);
    return () => {
      mq.removeEventListener("change", sync);
      rt.removeEventListener("change", sync);
    };
  }, [commit]);

  // O vigia do vidro rebaixou (ou o usuário restaurou) o nível automático.
  useEffect(() => {
    const sync = () => {
      if (!mounted.current) return;
      const p = prefsRef.current;
      commit(p, modeRef.current, resolveGlass(p.glass, glassEnv()));
    };
    window.addEventListener(GLASS_CHANGE_EVENT, sync);
    return () => window.removeEventListener(GLASS_CHANGE_EVENT, sync);
  }, [commit]);

  // Cursor custom (V1.0): uma regra <style id="ax-cursor"> no <head> — leitura direta
  // do localStorage no mount (anti-flash do ponteiro) e re-aplicação em mudança/outra aba.
  useEffect(() => {
    applyCursor(loadCursor());
    const sync = () => {
      invalidateCursor();
      applyCursor(loadCursor());
    };
    window.addEventListener(CURSOR_EVENT, sync);
    return () => window.removeEventListener(CURSOR_EVENT, sync);
  }, []);

  // Vidro NA MÃO (AxionAI v1.0): os sliders dos Ajustes aplicam direto nas variáveis
  // do <html> — blur/refração/depth/highlight/dispersão/saturação/luminosidade.
  useEffect(() => {
    applyGlassAdv();
    window.addEventListener(GLASS_ADV_EVENT, applyGlassAdv);
    return () => window.removeEventListener(GLASS_ADV_EVENT, applyGlassAdv);
  }, []);

  const setPrefs = useCallback(
    (next: Partial<ThemePrefs>, origin?: Origin) => {
      const prev = prefsRef.current;
      const merged: ThemePrefs = { ...prev, ...next };
      const resolved = resolveMode(merged.mode, systemLight());
      const tier = resolveGlass(merged.glass, glassEnv());
      const recolors = merged.palette !== prev.palette || resolved !== modeRef.current;
      const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
      const canAnimate =
        recolors &&
        merged.motion === "full" &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches &&
        typeof doc.startViewTransition === "function";
      if (!canAnimate) {
        commit(merged, resolved, tier);
        return;
      }
      // Revelação circular saindo do ponto clicado (Chromium e Safari 18+; nos outros a
      // troca é seca). O callback roda com o DOM já atualizado para a captura "nova".
      const html = document.documentElement;
      const box = html.getBoundingClientRect();
      const x = origin ? origin.x - box.left : box.width / 2;
      const y = origin ? origin.y - box.top : box.height / 2;
      const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
      html.style.setProperty("--vt-x", `${Math.round(x)}px`);
      html.style.setProperty("--vt-y", `${Math.round(y)}px`);
      html.style.setProperty("--vt-r", `${Math.ceil(radius)}px`);
      // data-vt=1 desliga as transições CSS durante a troca: só a revelação circular anima
      html.dataset.vt = "1";
      const release = () => {
        delete html.dataset.vt;
      };
      const vt = doc.startViewTransition(() => {
        flushSync(() => commit(merged, resolved, tier));
      }) as { finished?: Promise<void> };
      if (vt?.finished) void vt.finished.finally(release);
      else window.setTimeout(release, 900);
    },
    [commit],
  );

  // "Restaurar" volta a tentar o vidro ultra no automático (apaga o rebaixe do vigia).
  const reset = useCallback(
    (origin?: Origin) => {
      setAutoGlassOverride(null);
      setPrefs({ ...DEFAULT_PREFS }, origin);
    },
    [setPrefs],
  );

  const value = useMemo(() => ({ prefs, mode, glass, setPrefs, reset }), [prefs, mode, glass, setPrefs, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme precisa estar dentro de <ThemeProvider>");
  return ctx;
}
