"use client";
/**
 * ApprovalCard — a fila de aprovação do modo Code (RUN:/MCP:) como card de verdade,
 * no padrão "approval card" das libs de agent UI, re-vestido na identidade Axion
 * (vidro do CodeLog em volta, mono, chips). Sem código de terceiro. Sobre o bloco
 * antigo (um <pre> + 2 botões) ele adiciona:
 *   · classe de risco POR COMANDO espelhando o blocklist DANGER do axiond
 *     (axion-cpp/axiond.cpp) — o que o servidor bloqueia acende vermelho AQUI,
 *     antes de o usuário decidir;
 *   · MCP como chip próprio (código de terceiros → atenção por padrão);
 *   · cronômetro de espera + badge geral (risco alto / atenção / risco baixo).
 * A decisão continua EM LOTE: o contrato /api/step aprova tudo ou nada.
 */
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Switch } from "@/components/ui/Field";

type Level = "danger" | "warn" | "ok";
type Risk = { level: Level; why?: string };

/** Espelho do DANGER[] do axiond (mesmas regras, flavor JS) — mantenha em sincronia. */
const DANGER_RULES: [RegExp, string][] = [
  [/rm\s(-{1,2}\w[\w-]*\s+)*(\/|~|\$HOME)(\s|$)/, "rm em caminho absoluto/home"],
  [/(^|\s)(sudo|su)\s/, "escalada de privilégio"],
  [/\b(mkfs|mkswap|shred|wipefs|fdisk|parted)\b/, "destruição de disco/partição"],
  [/\bdd\b[^|;&]*\bof=\/dev\//, "gravação bruta em dispositivo"],
  [/>\s*\/dev\/(sd[a-z]|mmcblk|nvme|disk)/, "redirecionamento para dispositivo"],
  [/:\(\)\s*\{.*\};&?\s*:/, "fork bomb"],
  [/\b(shutdown|reboot|halt|poweroff)\b/, "desligar a máquina"],
  [/\bkill\s+-9\s+-1\b|\bkillall\b/, "matar todos os processos"],
  [/\b(curl|wget)\b[^|]*\|\s*(ba)?sh\b/, "script remoto direto no shell"],
];

/** Aquém do blocklist: o que merece amarelo, não vermelho. */
const WARN_RULES: [RegExp, string][] = [
  [/\brm\b/, "apagar arquivos"],
  [/\bgit push\b[^\n]*(-f\b|--force\b)/, "push com força"],
  [/\b(kill|pkill)\b/, "matar processos"],
  [/\bchmod\b[^\n]*777/, "permissão 777"],
];

function classify(cmd: string): Risk {
  if (cmd.startsWith("MCP: ")) return { level: "warn", why: "execução de terceiros (MCP)" };
  for (const [re, why] of DANGER_RULES) if (re.test(cmd)) return { level: "danger", why };
  for (const [re, why] of WARN_RULES) if (re.test(cmd)) return { level: "warn", why };
  return { level: "ok" };
}

const LV_ICON: Record<Level, string> = { danger: "error", warn: "warning", ok: "terminal" };
const LV_BADGE: Record<Level, string> = { danger: "risco alto", warn: "atenção", ok: "risco baixo" };
const LV_COLOR: Record<Level, string> = { danger: "var(--red)", warn: "var(--amber)", ok: "var(--green)" };

export function ApprovalCard({
  commands,
  auto,
  onAuto,
  onApprove,
}: {
  commands: string[];
  auto: boolean;
  onAuto: (v: boolean) => void;
  onApprove: (ok: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const risks = commands.map(classify);
  const worst: Level = risks.some((r) => r.level === "danger")
    ? "danger"
    : risks.some((r) => r.level === "warn")
      ? "warn"
      : "ok";
  const slide = reduce ? 0 : 6;
  const mm = Math.floor(sec / 60);
  const ss = String(sec % 60).padStart(2, "0");

  return (
    <motion.div
      className="approval p-3"
      initial={{ opacity: 0, y: slide }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.16 } }}
      exit={{ opacity: 0, y: slide, transition: { duration: 0.13 } }}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px] font-bold" style={{ color: "var(--amber)" }}>
        <Icon name="shield" size={18} fill />
        <span className="flex-1">o Axion quer executar no SEU terminal:</span>
        <span className="acard-badge" data-lv={worst}>
          <Icon name={LV_ICON[worst]} size={13} fill />
          {LV_BADGE[worst]}
        </span>
        <span className="acard-timer" aria-hidden="true">
          <Icon name="schedule" size={13} />
          {mm}:{ss}
        </span>
      </div>

      <div className="mb-2 flex flex-col gap-1.5">
        {commands.map((c, i) => {
          const r = risks[i];
          const mcp = c.startsWith("MCP: ");
          return (
            <div key={i} className="acard-chip" data-lv={r.level} title={r.why}>
              <Icon
                name={mcp ? "hub" : LV_ICON[r.level]}
                size={14}
                fill={r.level !== "ok"}
                style={{ color: LV_COLOR[r.level], flex: "none", marginTop: 2 }}
              />
              <span>
                {mcp ? c : "$ " + c}
                {r.why && <span className="sr-only"> — {r.why}</span>}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApprove(true)}>
          <Icon name="check" size={17} weight={700} />
          permitir
        </button>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => onApprove(false)}>
          <Icon name="close" size={16} />
          negar
        </button>
        <span className="ml-1 flex items-center gap-2 text-xs" style={{ color: "var(--mut)" }}>
          <Switch checked={auto} onChange={onAuto} label="auto-aprovar nesta conversa" />
          auto-aprovar nesta conversa
        </span>
      </div>
    </motion.div>
  );
}
