"use client";
/**
 * Seletor do modelo que responde: o Axion local, o automático (padrão de cada tarefa) ou
 * um modelo de um provedor na nuvem. Favoritos primeiro. A estrela e as capacidades são
 * gerenciadas em Ajustes → Provedores; aqui a estrela só indica.
 */
import type { ReactNode } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/ui/Sheet";
import type { Health } from "@/lib/chat/useAxionChat";
import { shortModel, type ModelInfo, type Provider, type ProvidersState } from "@/lib/providers/types";

function Row({
  on,
  onPick,
  lead,
  title,
  sub,
  chips,
}: {
  on: boolean;
  onPick: () => void;
  lead: ReactNode;
  title: string;
  sub?: string;
  chips?: ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} className="model-row" onClick={onPick}>
      <span className="grid w-7 shrink-0 place-items-center">{lead}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-bold">{title}</span>
        {sub && (
          <span className="t-xs block truncate" style={{ color: "var(--faint)" }}>
            {sub}
          </span>
        )}
      </span>
      {chips}
      <Icon name="check" size={18} weight={700} style={{ opacity: on ? 1 : 0, color: "var(--acc2)" }} />
    </button>
  );
}

function Cap({ on, children }: { on?: boolean; children: ReactNode }) {
  if (!on) return null;
  return <span className="cap cap--on">{children}</span>;
}

function ModelChips({ m }: { m: ModelInfo }) {
  return (
    <span className="flex shrink-0 gap-1">
      <Cap on={m.caps.reasoning}>raciocina</Cap>
      <Cap on={m.caps.vision}>visão</Cap>
      {m.ctx ? <span className="cap">{Math.round(m.ctx / 1000)}k</span> : null}
    </span>
  );
}

export function ModelPicker({
  open,
  onClose,
  value,
  onPick,
  health,
  state,
  onManage,
}: {
  open: boolean;
  onClose: () => void;
  value: string;
  onPick: (ref: string) => void;
  health: Health | null;
  state: ProvidersState | null;
  /** abre Ajustes na aba de provedores */
  onManage: () => void;
}) {
  const ready = (state?.providers ?? []).filter((p) => p.enabled && p.hasKey);
  const favs: { p: Provider; m: ModelInfo }[] = [];
  for (const p of ready) for (const m of p.models) if (m.fav) favs.push({ p, m });

  const pick = (ref: string) => {
    onPick(ref);
    onClose();
  };
  const localSub = health?.model
    ? `${health.model}${health.quant ? ` · ${health.quant}` : ""} — roda no aparelho, sem chave`
    : "roda no aparelho, sem chave";

  return (
    <Sheet title="Quem responde" icon="smart_toy" onClose={onClose} open={open}>
      <div className="flex flex-col gap-0.5" role="radiogroup" aria-label="Modelo que responde">
        <Row on={value === "local"} onPick={() => pick("local")} lead={<AtomLogo size={22} spin={false} />} title="Axion local" sub={localSub} />
        <Row
          on={value === "auto"}
          onPick={() => pick("auto")}
          lead={<Icon name="route" size={20} />}
          title="Automático"
          sub="o padrão de cada tarefa — conversa, código e pesquisa"
        />

        {favs.length > 0 && <div className="sec-title t-caps">favoritos</div>}
        {favs.map(({ p, m }) => (
          <Row
            key={`${p.id}/${m.id}`}
            on={value === `${p.id}/${m.id}`}
            onPick={() => pick(`${p.id}/${m.id}`)}
            lead={<Icon name="star" size={20} fill style={{ color: "var(--amber)" }} />}
            title={m.label || shortModel(m.id)}
            sub={p.name}
            chips={<ModelChips m={m} />}
          />
        ))}

        {ready.map((p) => {
          const models = p.models.filter((m) => !m.fav);
          if (!models.length) return null;
          return (
            <div key={p.id}>
              <div className="sec-title t-caps">{p.name}</div>
              {models.map((m) => (
                <Row
                  key={m.id}
                  on={value === `${p.id}/${m.id}`}
                  onPick={() => pick(`${p.id}/${m.id}`)}
                  lead={<Icon name="smart_toy" size={19} style={{ color: "var(--faint)" }} />}
                  title={m.label || shortModel(m.id)}
                  chips={<ModelChips m={m} />}
                />
              ))}
            </div>
          );
        })}
      </div>

      {ready.length === 0 && (
        <p className="t-sm mt-3" style={{ color: "var(--mut)" }}>
          nenhum provedor na nuvem cadastrado. Adicione uma chave (NVIDIA NIM, OpenAI, Z.AI, Gemini…) e o Axion passa a
          poder responder por eles.
        </p>
      )}
      <button type="button" className="btn btn-ghost mt-4 w-full" onClick={onManage}>
        <Icon name="hub" size={18} />
        gerenciar provedores
      </button>
    </Sheet>
  );
}
