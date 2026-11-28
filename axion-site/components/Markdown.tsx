"use client";

import { memo, useId } from "react";

/**
 * Markdown minimalista pro chat — headings, listas, código com botão copiar, tabelas
 * de verdade (com rolagem própria), links, RUN: chips do modo agente. Zero deps extras.
 *
 * Segurança: TODO texto passa por esc() antes de virar HTML (inclusive aspas), e um
 * link só nasce se o destino for http(s) limpo — sem aspas, espaços ou controles.
 * Nada que o modelo escreva consegue furar um atributo ou injetar tag.
 */
function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const URL_RE = /^https?:\/\/[^\s"'<>\\`]+$/;

/** `<a>` só para http(s) válido; qualquer outra coisa fica como texto simples. */
function link(href: string, text: string) {
  return URL_RE.test(href)
    ? `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>`
    : text;
}

/** formatação inline — `s` JÁ está escapado */
function inline(s: string) {
  return s
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?=[^*\w]|$)/g, "$1<em>$2</em>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) => link(href, text))
    // URL solta no texto (que não esteja dentro de um <a> já criado) também vira link
    .replace(/(^|[\s(])((?:https?:\/\/)[^\s<)"'`]*[^\s<)"'`.,;:!?])/g, (_m, pre: string, url: string) => pre + link(url, url));
}

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isSep = (c: string) => /^:?-{2,}:?$/.test(c.trim());

function MarkdownImpl({ src }: { src: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const fences: { lang: string; code: string }[] = [];
  let t = src.replace(/```(\w*)\n?([\s\S]*?)(?:```|$)/g, (_m, lang: string, code: string) => {
    fences.push({ lang, code });
    return `\u0000F${fences.length - 1}\u0000`;
  });
  t = esc(t);
  const out: string[] = [];
  let list: string | null = null;
  const flush = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  const lines = t.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const mF = l.trim().match(/^\u0000F(\d+)\u0000$/);
    if (mF) {
      flush();
      out.push(`\u0000F${mF[1]}\u0000`);
      continue;
    }
    let m: RegExpMatchArray | null;
    // tabela: linhas | a | b | seguidas (a 2ª pode ser o separador ---|---)
    if (isRow(l)) {
      flush();
      const rows: string[][] = [];
      while (i < lines.length && isRow(lines[i])) {
        rows.push(cells(lines[i]));
        i++;
      }
      i--;
      const hasHead = rows.length > 1 && rows[1].length === rows[0].length && rows[1].every(isSep);
      const head = hasHead ? rows[0] : null;
      const body = hasHead ? rows.slice(2) : rows;
      const n = Math.max(1, ...rows.map((r) => r.length));
      const row = (cs: string[], tag: "th" | "td") =>
        `<tr>${Array.from({ length: n }, (_, k) => `<${tag}>${inline(cs[k] ?? "")}</${tag}>`).join("")}</tr>`;
      out.push(
        `<div class="tscroll"><table>${head ? `<thead>${row(head, "th")}</thead>` : ""}<tbody>${body
          .map((r) => row(r, "td"))
          .join("")}</tbody></table></div>`,
      );
      continue;
    }
    if ((m = l.match(/^#{1,2}\s+(.*)/))) {
      flush();
      out.push(`<h2>${inline(m[1])}</h2>`);
      continue;
    }
    if ((m = l.match(/^#{3}\s+(.*)/))) {
      flush();
      out.push(`<h3>${inline(m[1])}</h3>`);
      continue;
    }
    if ((m = l.match(/^#{4,6}\s+(.*)/))) {
      flush();
      out.push(`<h4>${inline(m[1])}</h4>`);
      continue;
    }
    if ((m = l.match(/^\s*[-*]\s+(.*)/))) {
      if (list !== "ul") {
        flush();
        out.push("<ul>");
        list = "ul";
      }
      out.push(`<li>${inline(m[1])}</li>`);
      continue;
    }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
      if (list !== "ol") {
        flush();
        out.push("<ol>");
        list = "ol";
      }
      out.push(`<li>${inline(m[1])}</li>`);
      continue;
    }
    if ((m = l.match(/^>\s?(.*)/))) {
      flush();
      out.push(`<blockquote>${inline(m[1])}</blockquote>`);
      continue;
    }
    if (/^\s*(-{3,}|_{3,})\s*$/.test(l)) {
      flush();
      out.push("<hr>");
      continue;
    }
    if ((m = l.trim().match(/^RUN:\s*(.+)$/))) {
      flush();
      out.push(`<div class="runchip">⌨ <code>${m[1]}</code></div>`);
      continue;
    }
    if (l.trim() === "") {
      flush();
      continue;
    }
    flush();
    out.push(`<p>${inline(l)}</p>`);
  }
  flush();
  let html = out.join("");
  html = html.replace(/\u0000F(\d+)\u0000/g, (_m, i) => {
    const f = fences[Number(i)];
    const id = `${uid}c${i}`;
    const code = f.code.replace(/\n$/, "");
    return (
      `<pre><div class="codetop"><span>${f.lang}</span>` +
      `<button type="button" class="copy" data-code="${encodeURIComponent(code)}">copiar</button>` +
      `</div><code id="${id}">${esc(code)}</code></pre>`
    );
  });
  return (
    <div
      className="md"
      onClick={(e) => {
        const b = (e.target as HTMLElement).closest("button.copy");
        if (!b) return;
        const code = decodeURIComponent(b.getAttribute("data-code") || "");
        navigator.clipboard?.writeText(code).catch(() => {});
        b.textContent = "copiado ✓";
        setTimeout(() => (b.textContent = "copiar"), 1600);
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// memo: durante o streaming só a ÚLTIMA mensagem muda — as outras não reparsam nada
export const Markdown = memo(MarkdownImpl);
