"use client";
/**
 * Ajustes — uma folha com três abas: Aparência, Geral e Provedores.
 * Toda troca de tema irradia do ponto tocado (transição circular do ThemeProvider).
 */
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Field, Switch } from "@/components/ui/Field";
import { Segmented, type SegOption } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import type { GenPrefs, Health } from "@/lib/chat/useAxionChat";
import { GLASS_CHANGE_EVENT, getAutoGlassOverride, setAutoGlassOverride } from "@/lib/glass/watchdog";
import { loadPersona, PERSONA_EVENT, savePersona, type Persona } from "@/lib/persona";
import type { ProvidersApi } from "@/lib/providers/useProviders";
import { glassEnv } from "@/lib/theme";
import { applyGlassAdv, GLASS_ADV_DEFAULT, GLASS_ADV_EVENT, loadGlassAdv, saveGlassAdv, type GlassAdv } from "@/lib/theme/glassAdv";
import { FONT_OPTIONS, GLASS_OPTIONS, MODE_OPTIONS, MOTION_OPTIONS, type FontId, type GlassPref, type GlassTier, type ModePref, type MotionPref } from "@/lib/theme/prefs";
import { useTheme, type Origin } from "@/lib/theme/ThemeProvider";
import { APP_LABEL } from "@/lib/version";
import { CursorPicker } from "./CursorPicker";
import { PalettePicker } from "./PalettePicker";
import { ProvidersPanel } from "./ProvidersPanel";
import { WallpaperPicker } from "./WallpaperPicker";
import { LocalModelsPicker } from "./LocalModelsPicker";

export type SettingsTab = "appearance" | "general" | "models" | "providers";
const TABS: SegOption<SettingsTab>[] = [
  { id: "appearance", label: "Aparência" },
  { id: "general", label: "Geral" },
  { id: "models", label: "Modelos" },
  { id: "providers", label: "Provedores" },
];

const MODE_SEG: SegOption<ModePref>[] = [
  { id: "system", label: "Sistema", icon: "brightness_auto", desc: MODE_OPTIONS[0].desc },
  { id: "dark", label: "Escuro", icon: "dark_mode", desc: MODE_OPTIONS[1].desc },
  { id: "light", label: "Claro", icon: "light_mode", desc: MODE_OPTIONS[2].desc },
];
const GLASS_SEG: SegOption<GlassPref>[] = GLASS_OPTIONS.map((o) => ({ id: o.id, label: o.name, desc: o.desc }));
const MOTION_SEG: SegOption<MotionPref>[] = MOTION_OPTIONS.map((o) => ({ id: o.id, label: o.name, desc: o.desc }));

/** pilha de cada fonte, fixa — os cartões de tipografia mostram uma de cada vez */
const FONT_STACK: Record<FontId, string> = {
  grotesk: '"Space Grotesk", "Inter", sans-serif',
  geist: '"Geist", "Inter", sans-serif',
  manrope: '"Manrope", "Inter", sans-serif',
  inter: '"Inter", sans-serif',
  sora: '"Sora", "Inter", sans-serif',
  outfit: '"Outfit", "Inter", sans-serif',
  jakarta: '"Plus Jakarta Sans", "Inter", sans-serif',
  dmsans: '"DM Sans", "Inter", sans-serif',
  worksans: '"Work Sans", "Inter", sans-serif',
  rubik: '"Rubik", "Inter", sans-serif',
  nunito: '"Nunito", "Inter", sans-serif',
  plex: '"IBM Plex Sans", "Inter", sans-serif',
  archivo: '"Archivo", "Inter", sans-serif',
};

/** controle segmentado ocupando a linha inteira (abas e ajustes) */
const FULL_SEG = "flex w-full [&>button]:flex-1 [&>button]:text-center";

function originOf(e: MouseEvent<HTMLElement>): Origin {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="t-xs" style={{ color: "var(--faint)" }}>
      {children}
    </p>
  );
}

/** por que o vidro está neste nível (em "automático" a resposta vem do aparelho) */
function glassReason(glass: GlassTier, env: ReturnType<typeof glassEnv>, autoTier: string | null): string {
  if (glass === "blur") return "desfoque direto, sem refração nem brilho — o padrão Kurage: simples e rápido em qualquer aparelho.";
  if (glass === "ultra") return "medido neste aparelho: o Ultra passa — refração de verdade nas bordas e brilho que segue o dedo.";
  if (glass === "high") {
    return autoTier === "high"
      ? "o Ultra derrubou o ritmo dos frames neste aparelho, então o Axion rebaixou para Alto. Dá pra testar de novo."
      : "desfoque, saturação e brilho ligados (sem a refração SVG — este navegador não aplica filtro no vidro ou o aparelho é modesto).";
  }
  if (env.reduceTransparency) return "o sistema pede menos transparência (acessibilidade) e o Axion respeita: nível Plano.";
  if (!env.supportsBackdrop) return "este navegador não desfoca o fundo (sem backdrop-filter): nível Plano.";
  return "nível Plano.";
}

function Appearance({ onError, onToast }: { onError: (m: string) => void; onToast: (m: string) => void }) {
  const { prefs, mode, glass, setPrefs, reset } = useTheme();
  const [autoTier, setAutoTier] = useState(getAutoGlassOverride);
  const [retest, setRetest] = useState(false);

  useEffect(() => {
    const sync = () => setAutoTier(getAutoGlassOverride());
    window.addEventListener(GLASS_CHANGE_EVENT, sync);
    return () => window.removeEventListener(GLASS_CHANGE_EVENT, sync);
  }, []);

  const env = glassEnv();
  const glassPref = prefs.glass;
  const glassHint = glassPref === "auto" ? glassReason(glass, env, autoTier) : GLASS_OPTIONS.find((o) => o.id === glassPref)?.desc;
  const canRetest = glassPref === "auto" && glass === "high" && autoTier === "high";

  const reprobe = () => {
    setAutoGlassOverride(null);
    setRetest(true);
    window.setTimeout(() => setRetest(false), 8000);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="sec-title t-caps">paleta</div>
      <PalettePicker />

      <div className="sec-title t-caps">plano de fundo</div>
      <WallpaperPicker onError={onError} onToast={onToast} />

      <div className="sec-title t-caps">cursor</div>
      <CursorPicker onError={onError} onToast={onToast} />

      <div className="sec-title t-caps">modo</div>
      <Segmented label="Modo" className={FULL_SEG} value={prefs.mode} options={MODE_SEG} onChange={(v) => setPrefs({ mode: v })} />
      <Hint>{MODE_OPTIONS.find((o) => o.id === prefs.mode)?.desc}</Hint>

      <div className="sec-title t-caps">tipografia</div>
      <div className="grid grid-cols-2 gap-2.5">
        {FONT_OPTIONS.map((f) => (
          <button
            key={f.id}
            type="button"
            className="font-card"
            aria-pressed={prefs.font === f.id}
            onClick={(e) => setPrefs({ font: f.id }, originOf(e))}
          >
            <span className="text-[24px] font-bold leading-none tracking-tight" style={{ fontFamily: FONT_STACK[f.id], color: "var(--text)" }}>
              Axion
            </span>
            <span className="mt-1 text-[13px] font-bold" style={{ color: "var(--text)" }}>
              {f.name}
            </span>
            <span className="t-xs">{f.desc}</span>
          </button>
        ))}
      </div>

      <div className="sec-title t-caps">vidro</div>
      <Segmented label="Nível do vidro" className={FULL_SEG} value={prefs.glass} options={GLASS_SEG} onChange={(v) => setPrefs({ glass: v })} />
      <Hint>
        {glassHint}
        {mode === "light" && glass !== "flat" ? " No modo claro o vidro fica mais opaco, para o texto continuar legível." : ""}
      </Hint>
      {canRetest && (
        <button type="button" className="btn btn-ghost btn-sm self-start" onClick={reprobe}>
          <Icon name="speed" size={16} />
          {retest ? "medindo de novo…" : "testar de novo"}
        </button>
      )}
      <GlassSliders />

      <div className="sec-title t-caps">movimento</div>
      <Segmented label="Movimento" className={FULL_SEG} value={prefs.motion} options={MOTION_SEG} onChange={(v) => setPrefs({ motion: v })} />
      <Hint>{MOTION_OPTIONS.find((o) => o.id === prefs.motion)?.desc}</Hint>

      <button type="button" className="btn btn-ghost mt-5 w-full" onClick={(e) => reset(originOf(e))}>
        <Icon name="restart_alt" size={18} />
        restaurar padrão
      </button>
    </div>
  );
}

function General({
  health,
  gen,
  onGen,
  user,
  onLogout,
}: {
  health: Health | null;
  gen: GenPrefs;
  onGen: (patch: Partial<GenPrefs>) => void;
  user: string;
  onLogout: () => void;
}) {
  return (
    <div className="flex flex-col">
      <div className="sec-title t-caps">identidade (AxionAI v1.0)</div>
      <PersonaSection />
      <div className="sec-title t-caps">geração</div>
      <Field label="Raciocínio" hint="quanto o modelo pensa antes de responder. O Axion traduz para o campo certo de cada provedor (reasoning_effort, thinking, thinkingLevel…).">
        <div className="flex gap-1.5" role="radiogroup" aria-label="Nível de raciocínio">
          {(["low", "medium", "high"] as const).map((lv) => (
            <button key={lv} type="button" role="radio" aria-checked={gen.effort === lv} onClick={() => onGen({ effort: lv })} className="mode-chip"
              style={gen.effort === lv ? { background: "var(--c-primary)", color: "var(--c-onPrimary)", borderColor: "var(--c-primary)" } : undefined}>
              {lv === "low" ? "Low" : lv === "medium" ? "Medium" : "High"}
            </button>
          ))}
        </div>
      </Field>
      <details className="mt-2">
        <summary className="t-caps cursor-pointer" style={{ color: "var(--mut)" }}>avançado · temperatura</summary>
        <Field label="Temperatura" hint="0 é fiel e repetitivo · 1.2 é criativo. Vale para o modelo local e para os da nuvem.">
          <input type="range" className="range" min={0} max={1.2} step={0.05} value={gen.temp} aria-label="Temperatura" onChange={(e) => onGen({ temp: Number(e.target.value) })} />
          <span className="t-num w-11 text-right" style={{ color: "var(--text)" }}>{gen.temp.toFixed(2)}</span>
        </Field>
      </details>
      <Field label="Máximo de tokens" hint="tamanho máximo de cada resposta">
        <input
          type="number"
          className="input w-[96px]"
          min={128}
          max={2048}
          step={64}
          value={gen.maxTok}
          aria-label="Máximo de tokens"
          onChange={(e) => onGen({ maxTok: Math.min(2048, Math.max(128, Number(e.target.value) || 128)) })}
        />
      </Field>
      <Field
        label="Auto-aprovar comandos"
        hint="no modo Work o Axion executa sem pedir. Só deixe ligado em conversas em que você aceita o risco."
        danger
      >
        <Switch checked={gen.auto} onChange={(v) => onGen({ auto: v })} label="Auto-aprovar comandos" />
      </Field>

      <div className="sec-title t-caps">acesso</div>
      <Field
        label="Sessão"
        hint={
          user
            ? "conectado — o token vale 30 dias; sair revoga no servidor e aqui."
            : "servidor aberto: nenhum usuário cadastrado (axiond --add-user cria)."
        }
      >
        <div className="flex items-center gap-2">
          <span className="t-sm" style={{ color: "var(--text)" }}>
            {user || "aberto"}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout} disabled={!user}>
            <Icon name="logout" size={16} />
            sair
          </button>
        </div>
      </Field>

      <div className="sec-title t-caps">sobre</div>
      <div className="provider-card t-sm flex flex-col gap-1.5" style={{ color: "var(--mut)" }}>
        <div>
          <b style={{ color: "var(--text)" }}>Axion {APP_LABEL}</b> · backend {health?.version ? `v${health.version}` : "—"}
        </div>
        <div>
          servidor C++17 (axiond + {health?.engine || "llama.cpp"}) · modelo: {health?.model || "—"}
          {health?.quant ? ` (${health.quant})` : ""}
        </div>
        <div>API local · SSE · PTY (/term) · memórias SQLite · busca web · gateway de provedores</div>
        <div>as chaves dos provedores ficam só no servidor, num arquivo fechado — nunca no navegador.</div>
      </div>
    </div>
  );
}

export function SettingsSheet({
  open,
  tab,
  onTab,
  onClose,
  health,
  gen,
  onGen,
  providers,
  user,
  onLogout,
  onError,
  onToast,
}: {
  open: boolean;
  tab: SettingsTab;
  onTab: (t: SettingsTab) => void;
  onClose: () => void;
  health: Health | null;
  gen: GenPrefs;
  onGen: (patch: Partial<GenPrefs>) => void;
  providers: ProvidersApi;
  user: string;
  onLogout: () => void;
  onError: (message: string) => void;
  onToast: (message: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Ajustes" icon="settings" wide>
      <Segmented label="Abas de ajustes" className={FULL_SEG} value={tab} options={TABS} onChange={onTab} />
      <div className="mt-2">
        {tab === "appearance" && <Appearance onError={onError} onToast={onToast} />}
        {tab === "general" && <General health={health} gen={gen} onGen={onGen} user={user} onLogout={onLogout} />}
        {tab === "models" && (
          <div className="flex flex-col gap-2">
            <div className="sec-title t-caps">modelos locais</div>
            <LocalModelsPicker onToast={onToast} />
            <p className="t-xs" style={{ color: "var(--faint)" }}>
              Modelos .litertlm rodam no LiteRT-LM da Google (GPU quando o aparelho tem); .gguf no llama.cpp.
              A troca vale após reiniciar o axiond (bash start.sh).
            </p>
          </div>
        )}
        {tab === "providers" && <ProvidersPanel api={providers} onError={onError} onToast={onToast} />}
      </div>
    </Sheet>
  );
}

/** slider com rótulo e valor — o cara do vidro na mão (v0.16) */
function AdvSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  fmt,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="t-num w-12 text-right" style={{ color: "var(--text)" }}>
        {fmt(value)}
      </span>
    </Field>
  );
}

/**
 * Vidro NA MÃO (AxionAI v1.0) — desfoque, refração, Depth, highlight, dispersão,
 * saturação e luminosidade. Desligado = automático por aparelho (tiers do tema).
 * As técnicas vêm dos dois repos de liquid-glass que o usuário mandou: a lente
 * SDF (já nossa) ganhou multiplicador de força e o split RGB da dispersão.
 */
function GlassSliders() {
  const [adv, setAdv] = useState<GlassAdv>(() => loadGlassAdv());

  useEffect(() => {
    const sync = () => setAdv(loadGlassAdv());
    window.addEventListener(GLASS_ADV_EVENT, sync);
    return () => window.removeEventListener(GLASS_ADV_EVENT, sync);
  }, []);

  const patch = (p: Partial<GlassAdv>) => {
    const next = { ...adv, ...p };
    saveGlassAdv(next);
    applyGlassAdv();
    setAdv(next);
  };

  return (
    <div className="provider-card flex flex-col gap-1">
      <Field
        label="Ajustar na mão"
        hint={
          adv.manual
            ? "os valores abaixo mandam (por cima do nível automático)"
            : "desligado = automático: o Axion escolhe o nível pelo aparelho"
        }
      >
        <Switch checked={adv.manual} onChange={(v) => patch({ manual: v })} label="Ajustar o vidro na mão" />
      </Field>
      <Field label="Preset" hint="começa de um ponto pronto e ajuste os sliders depois">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Preset do vidro">
          {([
            ["clear", "Clear"],
            ["frosted", "Frosted"],
            ["tinted", "Tinted"],
            ["chromatic", "Chromatic"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={adv.preset === id}
              className="mode-chip"
              style={adv.preset === id ? { background: "var(--c-primary)", color: "var(--c-onPrimary)", borderColor: "var(--c-primary)" } : undefined}
              onClick={() => {
                const base: GlassAdv = { ...GLASS_ADV_DEFAULT, manual: true, preset: id };
                if (id === "clear") Object.assign(base, { blur: 10, refract: 0.5, depth: true, rim: 1.4, disp: 0, sat: 1.25, bright: 1.06, noise: 0.05, tint: "" });
                if (id === "frosted") Object.assign(base, { blur: 30, refract: 0, depth: false, rim: 0.7, disp: 0, sat: 1.1, bright: 1.02, noise: 0.18, tint: "" });
                if (id === "tinted") Object.assign(base, { blur: 22, refract: 0.8, depth: true, rim: 1.1, disp: 0, sat: 1.5, bright: 1.03, noise: 0.1, tint: "#4da3ff" });
                if (id === "chromatic") Object.assign(base, { blur: 18, refract: 1.6, depth: true, rim: 1.5, disp: 0.35, sat: 1.7, bright: 1.05, noise: 0.08, tint: "" });
                saveGlassAdv(base);
                applyGlassAdv();
                setAdv(loadGlassAdv());
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
      {adv.manual && (
        <>
          <AdvSlider
            label="Desfoque"
            hint="blur por trás do vidro (0 = sem blur nenhum)"
            value={adv.blur}
            min={0}
            max={40}
            step={1}
            fmt={(v) => `${Math.round(v)}px`}
            onChange={(v) => patch({ blur: v })}
          />
          <AdvSlider
            label="Refração"
            hint="força da lente que dobra o fundo nas bordas"
            value={adv.refract}
            min={0}
            max={2}
            step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ refract: v })}
          />
          <Field label="Depth" hint="a faixa 'lente' que dobra o fundo. Desligado = vidro plano (só blur e brilho)">
            <Switch checked={adv.depth} onChange={(v) => patch({ depth: v })} label="Depth" />
          </Field>
          <AdvSlider
            label="Highlight"
            hint="luz que segue o dedo na borda do vidro"
            value={adv.rim}
            min={0.4}
            max={2}
            step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ rim: v })}
          />
          <AdvSlider
            label="Dispersão"
            hint="split RGB nas bordas (aberração cromática, como lente de verdade)"
            value={adv.disp}
            min={0}
            max={1}
            step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ disp: v })}
          />
          <AdvSlider
            label="Saturação"
            hint="saturação do fundo atrás do vidro"
            value={adv.sat}
            min={0.5}
            max={2}
            step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ sat: v })}
          />
          <AdvSlider
            label="Luminosidade"
            hint="brilho do fundo atrás do vidro"
            value={adv.bright}
            min={0.8}
            max={1.3}
            step={0.01}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ bright: v })}
          />
          <AdvSlider
            label="Ruído"
            hint="grão fino que mata o banding do vidro (0 = liso)"
            value={adv.noise}
            min={0}
            max={1}
            step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ noise: v })}
          />
          <Field label="Tint" hint="cor do vidro (hex). Vazio = cor da paleta">
            <input
              type="color"
              className="input w-[64px] p-1"
              value={adv.tint || "#4da3ff"}
              aria-label="Cor do tint"
              onChange={(e) => patch({ tint: e.target.value })}
            />
            {adv.tint && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => patch({ tint: "" })}>
                limpar
              </button>
            )}
          </Field>
          <button
            type="button"
            className="btn btn-ghost btn-sm self-start"
            onClick={() => {
              saveGlassAdv({ ...GLASS_ADV_DEFAULT, manual: false });
              applyGlassAdv();
              setAdv(loadGlassAdv());
            }}
          >
            <Icon name="restart_alt" size={16} />
            voltar ao automático
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Identidade do AxionAI v1.0 (Ajustes → Geral): o nome da IA, como ela te chama e as
 * instruções personalizadas — tudo vai no system prompt de cada mensagem (body.persona).
 */
function PersonaSection() {
  const [p, setP] = useState<Persona>(() => loadPersona());

  useEffect(() => {
    const sync = () => setP(loadPersona());
    window.addEventListener(PERSONA_EVENT, sync);
    return () => window.removeEventListener(PERSONA_EVENT, sync);
  }, []);

  const patch = (next: Partial<Persona>) => {
    const merged = { ...p, ...next };
    setP(merged);
    savePersona(merged);
  };

  return (
    <div className="flex flex-col gap-1">
      <Field label="Nome do assistente" hint="como a IA se chama (vazio = Axion). Vale no site, no prompt e no AxionCode CLI.">
        <input
          className="input w-full"
          value={p.axName}
          placeholder="Axion"
          maxLength={24}
          aria-label="Nome do assistente"
          onChange={(e) => patch({ axName: e.target.value })}
        />
      </Field>
      <Field label="Como te chamam" hint="a IA vai te tratar por esse nome (vazio = pelo seu login)">
        <input
          className="input w-full"
          value={p.youName}
          placeholder="seu nome"
          maxLength={24}
          aria-label="Como te chamam"
          onChange={(e) => patch({ youName: e.target.value })}
        />
      </Field>
      <Field
        label="Instruções personalizadas"
        hint="valem pra toda conversa — estilo, tom, o que fazer e não fazer. O Axion recebe a cada mensagem."
      >
        <textarea
          className="input w-full"
          rows={4}
          value={p.instructions}
          placeholder="ex.: responda sempre em português direto, sem enrolação; use emojis só no modo LOL…"
          aria-label="Instruções personalizadas"
          onChange={(e) => patch({ instructions: e.target.value })}
        />
      </Field>
    </div>
  );
}
