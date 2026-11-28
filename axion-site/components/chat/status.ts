/** Estado do servidor em uma palavra + a cor do ponto (mesma leitura na sidebar e na top bar). */
import type { Health } from "@/lib/chat/useAxionChat";

export function statusOf(h: Health | null): { color: string; text: string; live: boolean } {
  if (!h) return { color: "var(--red)", text: "servidor fora", live: false };
  if (h.busy) return { color: "var(--amber)", text: "gerando…", live: false };
  if (!h.ok) return { color: "var(--red)", text: "modelo não carregou", live: false };
  return { color: "var(--green)", text: "local · C++ · pronto", live: true };
}
