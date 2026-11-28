"use client";
/**
 * Seletor de paletas: busca, filtro por família, grade de amostras (sempre nas cores do
 * modo em uso — trocou claro/escuro, a grade inteira acompanha) e "sortear".
 * Escolher dispara a transição circular do tema a partir do ponto tocado.
 * v0.15: as paletas criadas no aparelho (IA de visão sobre wallpaper) entram no topo,
 * com direito a apagar — e "em uso" usa getPalette, que também conhece as customizadas.
 */
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { Icon } from "@/components/Icon";
import { getPalette } from "@/lib/theme";
import { CUSTOM_PALETTES_EVENT, customToPalette, listCustom, removeCustom } from "@/lib/theme/customPalettes";
import { PALETTES, type ColorKey, type Palette, type PaletteFamily } from "@/lib/theme/palettes";
import { useTheme, type Origin } from "@/lib/theme/ThemeProvider";

const FAMILIES: ("Todas" | PaletteFamily)[] = ["Todas", "Assinatura", "Espectro", "Dupla", "Tríade", "Pastel", "base16"];
/** quantas amostras entram por vez (337 de uma vez pesa em celular fraquinho) */
const PAGE = 48;
const DOTS: ColorKey[] = ["bg", "surface", "primary", "secondary", "accent"];

/** ponto de onde a troca irradia: onde foi o toque/clique; pelo teclado, o centro do botão */
function originOf(e: MouseEvent<HTMLElement>): Origin {
  if (e.clientX || e.clientY) return { x: e.clientX, y: e.clientY };
  const r = e.currentTarget.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function PalettePicker() {
  const { prefs, mode, setPrefs } = useTheme();
  const [q, setQ] = useState("");
  const [family, setFamily] = useState<(typeof FAMILIES)[number]>("Todas");
  const [limit, setLimit] = useState(PAGE);
  const [customs, setCustoms] = useState<Palette[]>([]);
  const [delId, setDelId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCustoms(listCustom().map(customToPalette));
    sync();
    window.addEventListener(CUSTOM_PALETTES_EVENT, sync);
    return () => window.removeEventListener(CUSTOM_PALETTES_EVENT, sync);
  }, []);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...customs, ...PALETTES].filter(
      (p) =>
        (family === "Todas" || p.family === family) &&
        (!s || p.name.toLowerCase().includes(s) || p.id.includes(s) || p.credit.toLowerCase().includes(s)),
    );
  }, [q, family, customs]);
  const shown = list.slice(0, limit);
  const current = getPalette(prefs.palette);

  const pick = (id: string, e: MouseEvent<HTMLElement>) => setPrefs({ palette: id }, originOf(e));
  const shuffle = (e: MouseEvent<HTMLElement>) => {
    const pool = list.length ? list : PALETTES;
    pick(pool[Math.floor(Math.random() * pool.length)].id, e);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Icon
            name="search"
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--faint)" }}
          />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="buscar por nome ou origem…"
            aria-label="Buscar paleta"
            className="input w-full pl-9"
          />
        </div>
        <button
          type="button"
          className="icon-btn shrink-0"
          style={{ width: 40, height: 40 }}
          title="Sortear uma paleta"
          aria-label="Sortear uma paleta"
          onClick={shuffle}
        >
          <Icon name="casino" size={20} />
        </button>
      </div>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filtrar por família">
        {FAMILIES.map((f) => (
          <button
            key={f}
            type="button"
            className="pill"
            aria-pressed={family === f}
            onClick={() => {
              setFamily(f);
              setLimit(PAGE);
            }}
          >
            {f}
          </button>
        ))}
      </div>

      <p className="t-xs" style={{ color: "var(--faint)" }} aria-live="polite">
        {list.length} {list.length === 1 ? "paleta" : "paletas"} · em uso:{" "}
        <b style={{ color: "var(--text)" }}>{current.name}</b> ({mode === "dark" ? "escuro" : "claro"})
      </p>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((p) => {
          const isCustom = p.id.startsWith("ia-");
          return (
            <div key={p.id} className="relative">
              <button
                type="button"
                className="swatch w-full"
                aria-pressed={p.id === prefs.palette}
                title={p.credit ? `${p.name} · ${p.credit}` : p.name}
                onClick={(e) => pick(p.id, e)}
              >
                <span className="swatch-dots" aria-hidden="true">
                  {DOTS.map((k) => (
                    <i key={k} style={{ background: p[mode][k] }} />
                  ))}
                </span>
                <span className="truncate text-[12.5px] font-bold" style={{ color: "var(--text)" }}>
                  {p.name}
                </span>
                <span className="t-xs truncate">{isCustom ? "sua paleta" : p.family}</span>
              </button>
              {isCustom && delId !== p.id && (
                <button
                  type="button"
                  className="icon-btn absolute right-1 top-1"
                  style={{ width: 24, height: 24 }}
                  aria-label={`Apagar paleta ${p.name}`}
                  onClick={() => setDelId(p.id)}
                >
                  <Icon name="close" size={13} />
                </button>
              )}
              {isCustom && delId === p.id && (
                <div className="absolute inset-0 flex items-center justify-center gap-1.5 rounded-[12px]" style={{ background: "color-mix(in srgb, var(--c-bg) 82%, transparent)" }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      const next = removeCustom(p.id);
                      if (prefs.palette === p.id) setPrefs({ palette: PALETTES[0].id });
                      setDelId(null);
                      void next;
                    }}
                  >
                    apagar
                  </button>
                  <button type="button" className="t-xs underline" onClick={() => setDelId(null)}>
                    manter
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {list.length > shown.length && (
        <button type="button" className="btn btn-ghost w-full" onClick={() => setLimit((n) => n + PAGE)}>
          mostrar mais ({list.length - shown.length})
        </button>
      )}
      {!list.length && <p className="t-sm">nenhuma paleta encontrada por “{q}”.</p>}
    </div>
  );
}
