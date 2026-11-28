"use client";

/**
 * A2UI Card — renderiza um bloco ```a2ui (JSONL do protocolo v1.0 da Google)
 * com o renderer oficial: MessageProcessor (@a2ui/web_core) + A2uiSurface
 * (@a2ui/react) + basicCatalog. Ações do usuário (botões) sobem via
 * ActionListener e viram mensagem do usuário no chat (onAction).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { MessageProcessor } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import "@a2ui/react/styles";
import { Markdown } from "./Markdown";

type Surface = React.ComponentProps<typeof A2uiSurface>["surface"];

function parseJsonl(src: string): { msgs: unknown[]; err: string | null } {
  const s = src.trim();
  if (!s) return { msgs: [], err: null };
  try {
    const whole = JSON.parse(s) as unknown;
    return { msgs: Array.isArray(whole) ? whole : [whole], err: null };
  } catch {
    /* não é um JSON inteiro → tenta JSONL (uma mensagem por linha) */
  }
  const out: unknown[] = [];
  for (const line of s.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t));
    } catch (e) {
      return { msgs: out, err: (e as Error).message };
    }
  }
  return { msgs: out, err: null };
}

// Text do A2UI renderiza markdown com o renderer que o app fornece — reuso o
// mesmo Markdown do chat pra manter o visual consistente.
function ChatMarkdown({ markdown }: { markdown: string }): ReactNode {
  return <Markdown src={markdown} />;
}

export function A2uiCard({
  src,
  done,
  onAction,
}: {
  src: string;
  done: boolean;
  onAction?: (name: string, ctx: Record<string, unknown>) => void;
}) {
  const { msgs, err } = useMemo(() => parseJsonl(src), [src]);

  const proc = useMemo(() => {
    if (err || !msgs.length) return null;
    try {
      const p = new MessageProcessor(
        [basicCatalog],
        onAction
          ? (action) => {
              const ctx = (action.context || {}) as Record<string, unknown>;
              onAction(action.name, ctx);
            }
          : undefined
      );
      p.processMessages(msgs as Parameters<MessageProcessor["processMessages"]>[0]);
      return p;
    } catch (e) {
      console.warn("[a2ui] processMessages:", (e as Error).message);
      return { __err: (e as Error).message };
    }
    // src cobre msgs/err (derivados); remonta só quando o conteúdo muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, onAction]);

  const [surfaces, setSurfaces] = useState<Surface[]>([]);
  const perr = proc && "__err" in proc ? proc.__err : null;
  const processor = proc && !("__err" in proc) ? proc : null;

  useEffect(() => {
    if (!processor) {
      setSurfaces([]);
      return;
    }
    const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()) as Surface[]);
    sync();
    const a = processor.onSurfaceCreated(sync);
    const b = processor.onSurfaceDeleted(sync);
    return () => {
      a.unsubscribe();
      b.unsubscribe();
    };
  }, [processor]);

  if (!done) {
    return (
      <div className="a2ui-host a2ui-wait" style={{ animation: "ax-fadeup .45s cubic-bezier(.2,.8,.2,1) both" }}>
        🃏 card A2UI chegando…
      </div>
    );
  }
  if (err || perr) {
    return (
      <div className="a2ui-host a2ui-fail">
        <b>⚠ card A2UI inválido</b>
        <code>{(err || perr || "").slice(0, 220)}</code>
        <details>
          <summary>payload bruto</summary>
          <pre>{src.trim().slice(0, 1500)}</pre>
        </details>
      </div>
    );
  }
  if (!processor || surfaces.length === 0) return null;

  return (
    <div className="a2ui-host" style={{ animation: "ax-fadeup .45s cubic-bezier(.2,.8,.2,1) both" }}>
      <MarkdownComponentContext.Provider value={ChatMarkdown}>
        {surfaces.map((surface) => (
          <A2uiSurface key={surface.id} surface={surface} />
        ))}
      </MarkdownComponentContext.Provider>
      <div className="a2ui-tag">protocolo A2UI v1.0 · Google</div>
    </div>
  );
}
