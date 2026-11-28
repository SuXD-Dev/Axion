/**
 * A2UI (Agent-to-User Interface) — protocolo v1.0 da Google (github.com/a2ui-project/a2ui).
 * Parser de blocos ```a2ui no chat + card demo.
 *
 * O agente emite JSONL de mensagens do protocolo; o renderer (A2uiCard.tsx) usa
 * o MessageProcessor do @a2ui/web_core + A2uiSurface do @a2ui/react. Formato
 * compacto aceito pelo processor: um array com UM createSurface carregando
 * components e dataModel inline (como nas instructions do catálogo básico).
 */

export interface A2uiSeg {
  type: "text" | "a2ui";
  src: string;
}

/** Divide a resposta do modelo em segmentos texto / bloco a2ui, na ordem. */
export function parseA2uiSegments(src: string): A2uiSeg[] {
  const segs: A2uiSeg[] = [];
  let last = 0;
  // fence fechado ou aberto no meio do streaming (sem ``` final ainda)
  const re = /```a2ui[^\n]*\n([\s\S]*?)(?:```|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) segs.push({ type: "text", src: src.slice(last, m.index) });
    segs.push({ type: "a2ui", src: m[1] });
    last = re.lastIndex;
  }
  if (last < src.length) segs.push({ type: "text", src: src.slice(last) });
  return segs;
}

/** Card demo: enquete interativa com ChoicePicker + TextField + Button. */
export const DEMO_A2UI_JSONL = JSON.stringify([
  {
    version: "1.0",
    createSurface: {
      surfaceId: "axion_enquete",
      catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
      components: [
        { id: "root", component: "Card", child: "col" },
        { id: "col", component: "Column", children: ["titulo", "sub", "pergunta", "escolha", "campo", "enviar"], align: "stretch" },
        { id: "titulo", component: "Text", text: "## 🧪 Enquete A2UI" },
        { id: "sub", component: "Text", variant: "caption", text: "protocolo v1.0 da Google — componentes nativos, zero código executável do agente" },
        { id: "pergunta", component: "Text", text: "Qual recurso você mais quer no Axion v1.0?" },
        {
          id: "escolha",
          component: "ChoicePicker",
          variant: "mutuallyExclusive",
          options: [
            { label: "🚀 RAG em português", value: "rag" },
            { label: "🧠 Modelo maior (3B)", value: "3b" },
            { label: "🗣️ Voz (TTS/ASR)", value: "voz" },
            { label: "📱 App Android nativo", value: "android" },
          ],
          value: { "@path": "/escolha" },
        },
        {
          id: "campo",
          component: "TextField",
          label: "Sugestão livre (opcional)",
          placeholder: "escreve aí…",
          variant: "shortText",
          value: { "@path": "/sugestao" },
        },
        {
          id: "enviar",
          component: "Button",
          child: "enviar_txt",
          variant: "primary",
          action: {
            event: {
              name: "responderEnquete",
              context: { escolha: { "@path": "/escolha" }, sugestao: { "@path": "/sugestao" } },
            },
          },
        },
        { id: "enviar_txt", component: "Text", text: "🚀 Enviar resposta" },
      ],
      dataModel: { escolha: ["rag"], sugestao: "" },
    },
  },
]);

export const DEMO_A2UI_MSG =
  "Feito! Aqui está um card **A2UI** — o protocolo de UI generativa da Google, o mesmo que o Gemini usa para renderizar cards interativos sem enviar código executável:\n\n" +
  "```a2ui\n" +
  DEMO_A2UI_JSONL +
  "\n```\n\n" +
  "Escolha uma opção, escreva uma sugestão e aperte **Enviar** — sua resposta volta direto pra conversa. 🃏";
