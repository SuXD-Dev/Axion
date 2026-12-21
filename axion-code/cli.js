#!/usr/bin/env node
// ============================================================================
//  AxionCode CLI v0.1 — o par de programação universal (AxionAI v1.0)
//
//  Baseado na arquitetura do Claude Code / Codex CLI: AXION.md (memória de
//  projeto), slash-commands em .md, plugins em ~/.axioncode/plugins, API keys
//  universais (qualquer provedor OpenAI-compatible ou o Axion local no axiond).
//  O thinking é o AxionAI v1.0: a IA pensa ESCREVENDO no terminal e, se errar,
//  APAGA o próprio texto (<axdel:N>) e reescreve — como uma pessoa de verdade.
//
//  Zero dependências. Roda em qualquer Node 18+ (Termux incluído).
//
//  Uso:
//    axioncode                       → REPL interativo
//    axioncode providers add NOME https://api.x.com/v1 [modelo] [chave]
//    axioncode providers             → lista endpoints custom
//    axioncode models                → lista modelos do endpoint atual
//    axioncode --provider NOME       → usa um provedor cadastrado
//    axioncode --effort low|medium|high  → nível de raciocínio
//    axioncode --base-url ... --model ... --api-key ...  → one-off
//    axioncode "tarefa"              → one-shot (sai no fim)
//    axioncode --auto                → auto-aprova comandos (perigo!)
//    axioncode /help                 → slash-commands
//
//  Config: ~/.axioncode/settings.json
//    { "username": "suxd", "assistant": "Axion", "auto": false,
//      "provider": { "kind": "openai|local", "baseUrl": "...", "apiKey": "...",
//                    "model": "...", "think": true } }
//  Env sobrescreve: AXIONCODE_KIND, AXIONCODE_BASE_URL, AXIONCODE_API_KEY,
//                   AXIONCODE_MODEL, AXIONCODE_TOKEN (axiond local)
// ============================================================================
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const readline = require("readline");

const VERSION = "0.2.0";
const HOME = os.homedir();
const CFG_DIR = path.join(HOME, ".axioncode");
const SETTINGS = path.join(CFG_DIR, "settings.json");
const GLOBAL_AXION_MD = path.join(CFG_DIR, "AXION.md");
const COMMANDS_DIR = path.join(CFG_DIR, "commands");
const PLUGINS_DIR = path.join(CFG_DIR, "plugins");

// ------------------------------------------------------------------ utils
const C = process.stdout.isTTY
  ? { dim: "\x1b[2m", b: "\x1b[1m", r: "\x1b[31m", g: "\x1b[32m", y: "\x1b[33m", bl: "\x1b[36m", x: "\x1b[0m" }
  : { dim: "", b: "", r: "", g: "", y: "", bl: "", x: "" };

const say = (t) => process.stdout.write(t + "\n");
const warn = (t) => say(`${C.y}⚠ ${t}${C.x}`);
const die = (t) => { say(`${C.r}✗ ${t}${C.x}`); process.exit(1); };

function loadJSON(p, fb) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fb; }
}
function saveJSON(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

// ------------------------------------------------------------------ settings
const env = (k, d) => process.env[k] || d;

function loadSettings() {
  const s = loadJSON(SETTINGS, {});
  if (!s.provider) s.provider = {};
  s.username = String(s.username || env("AXIONCODE_USER", "")).slice(0, 24);
  s.assistant = String(s.assistant || env("AXIONCODE_ASSISTANT", "Axion")).slice(0, 24) || "Axion";
  s.auto = s.auto === true || process.argv.includes("--auto");
  s.think = s.provider.think !== false;
  s.provider.kind = env("AXIONCODE_KIND", s.provider.kind || "local");
  s.provider.baseUrl = env("AXIONCODE_BASE_URL", s.provider.baseUrl || "http://127.0.0.1:8080");
  s.provider.apiKey = env("AXIONCODE_API_KEY", s.provider.apiKey || env("AXIONCODE_TOKEN", ""));
  s.provider.model = env("AXIONCODE_MODEL", s.provider.model || "");
  // v0.2 — nível de raciocínio unificado (low|medium|high) e provedores custom
  s.provider.effort = env("AXIONCODE_EFFORT", s.provider.effort || "");
  if (!Array.isArray(s.providers)) s.providers = [];
  const argv = process.argv.slice(2);
  const pick = (flag) => { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : null; };
  const e = pick("--effort"); if (e) s.provider.effort = e;
  const prov = pick("--provider");
  if (prov) { const p = s.providers.find((x) => x.name === prov); if (p) s.provider = { ...s.provider, ...p }; }
  const b = pick("--base-url"); if (b) s.provider.baseUrl = b;
  const m = pick("--model"); if (m) s.provider.model = m;
  const k = pick("--api-key"); if (k) s.provider.apiKey = k;
  return s;
}
const SET = loadSettings();
const assistant = SET.assistant || "Axion";
const username = SET.username;

// ------------------------------------------------------------------ AXION.md
function loadAxionMd(cwd) {
  let out = "";
  for (const p of [GLOBAL_AXION_MD, path.join(cwd, "AXION.md"), path.join(cwd, "CLAUDE.md")]) {
    try {
      const t = fs.readFileSync(p, "utf8").trim();
      if (t) out += `\n\n[INSTRUÇÕES DE ${p}]\n${t.slice(0, 8000)}`;
    } catch { /* arquivo opcional */ }
  }
  return out;
}

// ------------------------------------------------------------------ slash-commands (.md estilo Claude Code) + plugins
function loadCommands(cwd) {
  const cmds = new Map();
  const scan = (dir, prefix) => {
    try {
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith(".md")) continue;
        const name = prefix ? `${prefix}:${f.slice(0, -3)}` : f.slice(0, -3);
        try { cmds.set(name, fs.readFileSync(path.join(dir, f), "utf8")); } catch { /* ignora */ }
      }
    } catch { /* dir opcional */ }
  };
  scan(path.join(cwd, ".axion", "commands"), "");
  scan(COMMANDS_DIR, "");
  // plugins: plugins/<nome>/plugin.json + commands/*.md (estilo marketplace)
  try {
    for (const p of fs.readdirSync(PLUGINS_DIR)) {
      const meta = loadJSON(path.join(PLUGINS_DIR, p, "plugin.json"), null);
      if (!meta) continue;
      scan(path.join(PLUGINS_DIR, p, "commands"), meta.name || p);
    }
  } catch { /* sem plugins */ }
  return cmds;
}

function listPlugins() {
  try {
    return fs.readdirSync(PLUGINS_DIR).filter((p) => fs.existsSync(path.join(PLUGINS_DIR, p, "plugin.json")));
  } catch { return []; }
}

// ------------------------------------------------------------------ system prompt (AxionAI v1.0)
function systemPrompt(cwd) {
  return (
    `Você é o ${assistant} (AxionCode CLI v0.1) — o par de programação de ${username || "quem te usa"}, ` +
    `rodando DIRETO no terminal dele. cwd: ${cwd}.` +
    (username ? ` Trate o usuário por ${username}.` : "") +
    `\n\n## AXION AI v1.0 — PENSAMENTO AVANÇADO
Você pensa ESCREVENDO, como uma pessoa de verdade:
· raciocina em voz alta no meio da resposta, em frases curtas;
· pensa ANTES de executar (1 linha dizendo o que o comando vai fazer);
· ERROU ou mudou de ideia enquanto escrevia? APAGUE e reescreva: emita <axdel:N> —
  N = caracteres a apagar DO FIM da sua própria mensagem. O terminal apaga de verdade.
  Use à vontade, sem vergonha. Nunca explique o marcador.\n` +
    `\n## FERRAMENTAS (protocolo universal — funciona em QUALQUER modelo)
Quando precisar ler arquivos, escrever ou rodar comandos, responda com UM bloco:
\`\`\`axtool
{"tool":"bash","cmd":"ls -la"}
\`\`\`
Ferramentas: bash{cmd} · read{path} · write{path,content} · edit{path,find,replace}
O terminal roda o comando (com aprovação do usuário, se ligada) e devolve o resultado.
Sem bloco axtool = resposta final. Um bloco por vez.` +
    `\n\n## AMBIENTE
Termux/Android (Linux). Comandos do busybox/coreutils do Termux. $PREFIX=$HOME/../usr.` +
    loadAxionMd(cwd)
  );
}

// ------------------------------------------------------------------ streaming com AxionAI (erase real no terminal)
class Stream {
  constructor() {
    this.rendered = "";   // o texto DA MENSAGEM (como o site mostra na bolha)
    this.raw = "";        // pedaço cru ainda não processado (possível marcador quebrado)
  }
  /** apaga N caracteres do fim da mensagem — como o site faz na bolha.
   *  TTY: ANSI sobe as linhas e apaga de verdade. Pipe/log: marca a correção */
  erase(n) {
    if (!this.rendered.length) return;
    const cut = Math.min(n, this.rendered.length);
    const removed = this.rendered.slice(this.rendered.length - cut);
    this.rendered = this.rendered.slice(0, this.rendered.length - cut);
    if (!process.stdout.isTTY) {
      process.stdout.write(`\n${C.dim}↺ AxionAI: apagou ${cut} e reescreveu${C.x}\n`);
      return;
    }
    const up = (removed.match(/\n/g) || []).length;
    const tail = this.rendered.slice(this.rendered.lastIndexOf("\n") + 1);
    process.stdout.write(`\x1b[${up}A\x1b[J` + tail);
  }
  emit(t) {
    this.rendered += t;
    process.stdout.write(t);
  }
  text(t) {
    this.raw += t;
    for (;;) {
      const m = this.raw.match(/<axdel:(\d+)>/);
      if (m && m.index !== undefined) {
        const before = this.raw.slice(0, m.index);
        if (before) this.emit(before);
        this.erase(parseInt(m[1], 10) || 0);
        this.raw = this.raw.slice(m.index + m[0].length);
        continue;
      }
      // segura um sufixo que possa ser marcador incompleto ("<axde" pode virar "<axdel:8>")
      const pend = this.raw.match(/(?:<axd?e?l?(?::?\d*)?)$/);
      const holdLen = pend && pend[0] ? pend[0].length : 0;
      const printable = this.raw.slice(0, this.raw.length - holdLen);
      if (printable) this.emit(printable);
      this.raw = this.raw.slice(this.raw.length - holdLen);
      return;
    }
  }
  flush() {
    if (this.raw) {
      this.emit(this.raw);
      this.raw = "";
    }
    return this.rendered;
  }
}

// ------------------------------------------------------------------ provedores
/** adapta cada "kind" pro mesmo render: onReason(t), onText(t), onErase(n), then(finalText) */
function chatStream(provider, sys, history, think, handlers) {
  return new Promise((resolve, reject) => {
    if (provider.kind === "local") return chatLocal(provider, sys, history, think, handlers, resolve, reject);
    return chatOpenAI(provider, sys, history, think, handlers, resolve, reject);
  });
}

function readSSE(res, onEvent) {
  return new Promise((resolve, reject) => {
    let buf = "";
    res.setEncoding("utf8");
    res.on("data", (d) => {
      buf += d.replace(/\r\n/g, "\n");   // provedores mandam CRLF; normaliza pra splitar
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, i);
        buf = buf.slice(i + 2);
        for (const line of frame.split("\n")) {
          if (line.startsWith("data:")) onEvent(line.slice(5).trim());
        }
      }
    });
    res.on("end", resolve);
    res.on("error", reject);
  });
}

function httpJson(url, opts) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? require("https") : require("http");
    const req = lib.request(u, opts, (res) => resolve(res));
    req.on("error", reject);
    if (opts.body) {
      // Content-Length explícito: sem ele, alguns servidores (BaseHTTPRequestHandler,
      // por exemplo) leem o corpo como vazio
      req.setHeader("Content-Length", Buffer.byteLength(opts.body));
      req.write(opts.body);
    }
    req.end();
  });
}

/** Axion local (axiond) — SSE com reasoning/erase do AxionAI nativo */
function chatLocal(p, sys, history, think, h, resolve, reject) {
  const body = JSON.stringify({
    content: history[history.length - 1]?.content || "",
    session_id: p.sessionId || "",
    mode: p.mode || "code",
    think,
    ...(p.effort ? { effort: p.effort } : {}),
    max_tokens: p.maxTokens || 2048,
    persona: p.persona || undefined,
    auto: p.autoApprove === true,
  });
  httpJson(p.baseUrl.replace(/\/+$/, "") + "/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(p.apiKey ? { Authorization: "Bearer " + p.apiKey } : {}),
    },
    body,
  })
    .then(async (res) => {
      if (res.statusCode !== 200) {
        let msg = "";
        res.on("data", (d) => (msg += d));
        res.on("end", () => reject(new Error(`axiond HTTP ${res.statusCode}: ${msg.slice(0, 160)}`)));
        return;
      }
      let final = "";
      await readSSE(res, (data) => {
        let j;
        try { j = JSON.parse(data); } catch { return; }
        if (j.type === "reasoning") h.onReason(j.text || "");
        else if (j.type === "delta") { final += j.text || ""; h.onText(j.text || ""); }
        else if (j.type === "erase") { const n = Math.min(j.n || 0, final.length); final = final.slice(0, final.length - n); h.onErase(n); }
        else if (j.type === "error") { j.message && warn(j.message); }
        else if (j.type === "done") { /* fim */ }
      });
      h.onDone && h.onDone();
      resolve(final);
    })
    .catch(reject);
}

/** qualquer provedor OpenAI-compatible (NIM, OpenRouter, Z.AI, Groq, DeepSeek…) */
function chatOpenAI(p, sys, history, think, h, resolve, reject) {
  const msgs = [{ role: "system", content: sys }, ...history.map((m) => ({ role: m.role, content: m.content }))];
  const body = JSON.stringify({
    model: p.model || "default",
    messages: msgs,
    stream: true,
    temperature: 0.7,
    ...(p.effort ? { reasoning_effort: p.effort } : {}),
    max_tokens: p.maxTokens || 2048,
    ...(think && p.kind !== "local"
      ? { chat_template_kwargs: { thinking: true } }
      : { chat_template_kwargs: { thinking: false } }),
  });
  httpJson(p.baseUrl.replace(/\/+$/, "") + "/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(p.apiKey ? { Authorization: "Bearer " + p.apiKey } : {}),
    },
    body,
  })
    .then(async (res) => {
      if (res.statusCode !== 200) {
        let msg = "";
        res.on("data", (d) => (msg += d));
        res.on("end", () => reject(new Error(`HTTP ${res.statusCode}: ${msg.slice(0, 160)}`)));
        return;
      }
      // provedor respondeu SEM stream (ignorou stream:true — acontece)? parse direto
      if ((res.headers["content-type"] || "").includes("application/json")) {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (d) => (body += d));
        res.on("end", () => {
          try {
            const j = JSON.parse(body);
            const msg = j.choices?.[0]?.message || {};
            const err = j.error?.message;
            if (err) return reject(new Error(String(err).slice(0, 160)));
            if (msg.reasoning_content) h.onReason(String(msg.reasoning_content));
            const st = new Stream();
            if (msg.content) h.onText(String(msg.content));
            h.onDone && h.onDone();
            resolve(st.flush());
          } catch (e) {
            reject(new Error("resposta não interpretável do provedor: " + body.slice(0, 120)));
          }
        });
        return;
      }
      const st = new Stream();
      let inReason = false;
      await readSSE(res, (data) => {
        if (data === "[DONE]") return;
        let j;
        try { j = JSON.parse(data); } catch { return; }
        const d = j.choices?.[0]?.delta || {};
        if (d.reasoning_content) { if (!inReason) inReason = true; h.onReason(d.reasoning_content); }
        if (d.reasoning && !d.content) { inReason = true; h.onReason(d.reasoning); }
        if (d.content) {
          if (inReason) { inReason = false; process.stdout.write("\n"); }
          h.onText(d.content);
        }
      });
      h.onDone && h.onDone();
      resolve(st.flush());
    })
    .catch(reject);
}

// ------------------------------------------------------------------ ferramentas (bash/read/write/edit)
const BLOCKED = [
  /rm\s+-rf?\s+\/(\s|$)/, /mkfs/, /dd\s+.*of=\/dev/, /:\(\)\{.*\};:/,
  /shutdown|reboot|poweroff/, /:\s*:\s*\{\s*:\s*;\s*\}\s*;/, />\/dev\/sd/, /chmod\s+-R\s+777\s+\//,
];

function runTool(tool, cwd, auto) {
  return new Promise((resolve) => {
    if (tool.tool === "bash") {
      const cmd = String(tool.cmd || "");
      if (!cmd) return resolve({ out: "", err: "comando vazio" });
      if (BLOCKED.some((r) => r.test(cmd))) return resolve({ out: "", err: "🛡 bloqueado por segurança: " + cmd });
      say(`${C.bl}▸ $ ${cmd}${C.x}`);
      if (!auto) {
        const ok = require("readline").createInterface({ input: process.stdin, output: process.stdout });
        // aprovação síncrona-ish: pergunta e segue
        return ok.question(`${C.y}  aprovar? [y/N] ${C.x}`, (a) => {
          ok.close();
          if (!/^(s|y|sim|yes)/i.test(a || "")) return resolve({ out: "", err: "(negado pelo usuário)" });
          execFile("/bin/sh", ["-c", cmd], { cwd, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
            resolve({
              out: String(stdout || "").slice(0, 8000),
              err: String(err ? (stderr || err.message) : "").slice(0, 4000),
              code: err ? (err.code ?? 1) : 0,
            });
          });
        });
      }
      return execFile("/bin/sh", ["-c", cmd], { cwd, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({
          out: String(stdout || "").slice(0, 8000),
          err: String(err ? (stderr || err.message) : "").slice(0, 4000),
          code: err ? (err.code ?? 1) : 0,
        });
      });
    }
    try {
      if (tool.tool === "read") {
        const p = path.resolve(cwd, String(tool.path || ""));
        resolve({ out: fs.readFileSync(p, "utf8").slice(0, 12000) });
      } else if (tool.tool === "write") {
        const p = path.resolve(cwd, String(tool.path || ""));
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, String(tool.content ?? ""), "utf8");
        resolve({ out: `escrito: ${p} (${String(tool.content ?? "").length} bytes)` });
      } else if (tool.tool === "edit") {
        const p = path.resolve(cwd, String(tool.path || ""));
        const cur = fs.readFileSync(p, "utf8");
        const find = String(tool.find ?? "");
        if (!cur.includes(find)) return resolve({ out: "", err: "trecho não encontrado: " + find.slice(0, 80) });
        fs.writeFileSync(p, cur.replace(find, String(tool.replace ?? "")), "utf8");
        resolve({ out: `editado: ${p}` });
      } else {
        resolve({ out: "", err: "ferramenta desconhecida: " + tool.tool });
      }
    } catch (e) {
      resolve({ out: "", err: e.message });
    }
  });
}

const TOOL_FENCE = /```axtool\s*\n([\s\S]*?)```/g;

function parseTools(reply) {
  const tools = [];
  for (const m of reply.matchAll(TOOL_FENCE)) {
    try { tools.push(JSON.parse(m[1].trim())); } catch { /* fence malformado: ignora */ }
  }
  return tools;
}

// ------------------------------------------------------------------ REPL
async function main() {
  const argv = process.argv.slice(2).filter((a) => a !== "--auto");
  const cwd = process.cwd();

  // v0.2 — provedores custom (endpoints próprios) e descoberta de modelos
  if (argv[0] === "providers") {
    const sub = argv[1];
    if (sub === "add") {
      const [name, baseUrl, model, apiKey] = argv.slice(2);
      if (!name || !baseUrl) { warn("uso: axioncode providers add <nome> <baseUrl> [modelo] [apiKey]"); return; }
      SET.providers = SET.providers.filter((x) => x.name !== name);
      SET.providers.push({ name, baseUrl, model: model || "", apiKey: apiKey || "", kind: "openai" });
      saveJSON(SETTINGS, SET);
      say(`${C.g}✓${C.x} provedor '${name}' salvo — use: axioncode --provider ${name}`);
      return;
    }
    if (sub === "rm") {
      SET.providers = SET.providers.filter((x) => x.name !== argv[2]);
      saveJSON(SETTINGS, SET);
      say(`${C.g}✓${C.x} removido`);
      return;
    }
    say(`${C.b}provedores custom:${C.x}`);
    for (const p of SET.providers)
      say(`  ${p.name} · ${p.baseUrl} · ${p.model || "(padrão)"}${p.apiKey ? " · chave ✓" : ""}`);
    return;
  }
  if (argv[0] === "models") {
    const base = (SET.provider.baseUrl || "").replace(/\/+$/, "");
    if (!base) { warn("sem baseUrl — use --base-url ou cadastre: axioncode providers add"); return; }
    const headers = { "Content-Type": "application/json" };
    if (SET.provider.apiKey) headers.Authorization = "Bearer " + SET.provider.apiKey;
    try {
      const res = await fetch(base + "/models", { headers });
      const j = await res.json();
      say(`${C.b}modelos em ${base}:${C.x}`);
      for (const m of (j.data || []).map((x) => x.id).filter(Boolean)) say(`  ${m}`);
      say(`${C.dim}use: axioncode --model <id>${C.x}`);
    } catch (e) { warn("não consegui listar modelos: " + e.message); }
    return;
  }
  const oneShot = argv.find((a) => !a.startsWith("/"));
  fs.mkdirSync(CFG_DIR, { recursive: true });

  say(`${C.b}${assistant}Code${C.x} ${C.dim}v${VERSION} — AxionAI v1.0 · universal (OpenAI-compatible + Axion local)${C.x}`);
  say(`${C.dim}provedor: ${SET.provider.kind} · modelo: ${SET.provider.model || "(padrão)"} · aprovação: ${SET.auto ? "AUTO (cuidado!)" : "pergunta"} · AXION.md: ${fs.existsSync(path.join(cwd, "AXION.md")) ? "projeto ✓" : fs.existsSync(GLOBAL_AXION_MD) ? "global ✓" : "nenhum"}${C.x}`);
  say(`${C.dim}/help comandos · /model troca · /plugin plugins · providers/models (CLI)${C.x}${SET.provider.effort ? `${C.dim} · raciocínio: ${SET.provider.effort}${C.x}` : ""}\n`);

  const commands = loadCommands(cwd);
  let history = [];
  let turnCount = 0;

  const renderReason = (t) => process.stdout.write(`${C.dim}${t}${C.x}`);

  async function agentTurn(userText) {
    history.push({ role: "user", content: userText });
    for (let it = 0; it < 12; it++) {
      const st = new Stream();
      let reply = "";
      try {
        reply = await chatStream(
          { ...SET.provider, autoApprove: SET.auto, persona: { assistant, user: username } },
          systemPrompt(cwd),
          history,
          SET.think,
          {
            onReason: renderReason,
            onText: (t) => st.text(t),
            onErase: (n) => st.erase(n),
          },
        );
      } catch (e) {
        warn("falou com o provedor: " + e.message);
        return;
      }
      st.flush();
      say("");
      const tools = parseTools(reply);
      history.push({ role: "assistant", content: reply });
      if (!tools.length) return;
      for (const tool of tools) {
        const r = await runTool(tool, cwd, SET.auto);
        let result = `[TOOL RESULT ${tool.tool}] exit=${r.code ?? 0}\n${r.out || ""}${r.err ? "\n[ERRO] " + r.err : ""}`.slice(0, 9000);
        history.push({ role: "user", content: result });
        if (r.out) say(`${C.g}${r.out.split("\n").slice(0, 14).join("\n")}${r.out.split("\n").length > 14 ? "\n… (cortado)" : ""}${C.x}`);
        if (r.err) say(`${C.r}${r.err.split("\n").slice(0, 6).join("\n")}${C.x}`);
      }
    }
    warn("limite de 12 rodadas de ferramenta atingido");
  }

  const help = () => {
    say(`${C.b}comandos:${C.x} /help /clear /model <id> /assistant <nome> /think on|off /auto on|off`);
    say(`          /provider (mostra) /plugin (lista · add <git-url>) /md (mostra AXION.md) /exit`);
    if (commands.size) say(`${C.b}custom:${C.x} /${[...commands.keys()].join(" /")}`);
  };

  async function slash(line) {
    const [cmd, ...rest] = line.slice(1).split(/\s+/);
    const arg = rest.join(" ");
    if (cmd === "help") return help();
    if (cmd === "exit" || cmd === "quit") process.exit(0);
    if (cmd === "clear") { history = []; say(`${C.dim}contexto limpo${C.x}`); return; }
    if (cmd === "model") { SET.provider.model = arg; saveJSON(SETTINGS, { ...SET, provider: SET.provider }); say(`modelo → ${arg || "(padrão)"}`); return; }
    if (cmd === "assistant") { SET.assistant = arg || "Axion"; saveJSON(SETTINGS, SET); say(`assistente → ${SET.assistant} (nova conversa usa)`); return; }
    if (cmd === "think") { SET.think = arg !== "off"; say(`think (AxionAI) → ${SET.think ? "ON (dobra separada)" : "OFF — pensa escrevendo e apaga"}`); return; }
    if (cmd === "auto") { SET.auto = arg === "on"; saveJSON(SETTINGS, SET); say(`auto-aprovar → ${SET.auto ? "LIGADO (cuidado)" : "off"}`); return; }
    if (cmd === "provider") { say(JSON.stringify({ ...SET.provider, apiKey: SET.provider.apiKey ? "••••" + SET.provider.apiKey.slice(-4) : "" }, null, 2)); return; }
    if (cmd === "md") { say(loadAxionMd(cwd) || `${C.dim}(sem AXION.md — crie ./AXION.md ou ~/.axioncode/AXION.md)${C.x}`); return; }
    if (cmd === "plugin") {
      if (arg.startsWith("add ")) {
        const url = arg.slice(4).trim();
        say(`clonando ${url}…`);
        execFile("git", ["clone", "--depth", "1", url, path.join(PLUGINS_DIR, path.basename(url, ".git"))], { timeout: 90_000 }, (e) => {
          say(e ? `${C.r}falhou: ${e.message}${C.x}` : `${C.g}plugin instalado ✓ (reinicie os comandos)${C.x}`);
        });
        return;
      }
      const ps = listPlugins();
      say(ps.length ? ps.join("\n") : `${C.dim}nenhum plugin — /plugin add <git-url> instala${C.x}`);
      return;
    }
    const custom = commands.get(cmd) || commands.get(line.slice(1).split(/\s+/)[0]);
    if (custom) {
      const filled = custom.replace(/\$ARGUMENTS/g, arg).trim();
      say(`${C.dim}(/${cmd})${C.x}`);
      return agentTurn(filled);
    }
    say(`${C.y}? comando ${cmd} não existe — /help${C.x}`);
  }

  if (oneShot) return agentTurn(oneShot);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: `${C.b}${assistant}❯${C.x} ` });
  rl.prompt();
  rl.on("line", async (line) => {
    const t = line.trim();
    if (!t) return rl.prompt();
    if (t.startsWith("/")) await slash(t);
    else await agentTurn(t);
    turnCount++;
    rl.prompt();
  });
  rl.on("close", () => { say(`\n${C.dim}até mais 👋${C.x}`); process.exit(0); });
}

main().catch((e) => die(e.stack || e.message));
