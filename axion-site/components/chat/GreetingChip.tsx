"use client";
/**
 * Chip de sugestão da saudação — tipo compartilhado entre o hero (Greeting) e a
 * MessageList (que decide se desenha o hero ou as mensagens).
 */
export interface Chip {
  /** a pergunta que vai pro compositor */
  q: string;
  /** rótulo curto exibido no pill */
  t: string;
  /** legenda (tooltip/aria) */
  s: string;
  /** liga o modo Work antes de enviar */
  ag?: boolean;
  icon?: string;
}
