"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Glass } from "@/components/ui/Glass";
import { login } from "@/lib/api";

const REPO_URL = "https://github.com/SuXD-Dev/Axion";
const BASE: string = (process.env.NEXT_PUBLIC_BASE_PATH as string) || "";

/** Portão de acesso — usuário e senha criados no servidor (axiond --add-user).
 *
 *  Na prévia pública (GitHub Pages) não existe axiond atrás desta página: em vez
 *  do formulário de login, mostra o cartão "prévia web" com o Playground — a
 *  demo sem conta / com API key do visitante.
 */
export default function Gate({ onLogin }: { onLogin: (token: string, user: string) => Promise<void> }) {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [publicWeb, setPublicWeb] = useState(false);
  const titleId = useId();

  useEffect(() => {
    // hostname *.github.io = deploy estático, não há servidor para autenticar
    if (typeof location !== "undefined" && location.hostname.endsWith(".github.io")) {
      setPublicWeb(true);
      return;
    }
    document.getElementById("gateUser")?.focus();
  }, []);

  const go = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!user.trim() || !pass || busy) return;
    setBusy(true);
    setErr("");
    try {
      const j = await login(user.trim(), pass);
      await onLogin(j.token, j.user);
    } catch (e2) {
      setErr("⚠ " + (e2 as Error).message);
      setBusy(false);
    }
  };

  if (publicWeb) {
    return (
      <div
        className="scrim grid place-items-center p-4"
        style={{ zIndex: 100, backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
      >
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="w-[min(92vw,440px)]" style={{ outline: "none" }}>
          <Glass radius={28} rim={14} blur={22} className="p-8 text-center" style={{ animation: "ax-pop .5s cubic-bezier(.18,1.2,.3,1) both" }}>
            <div className="mx-auto w-fit" style={{ animation: "ax-floaty 5s ease-in-out infinite" }}>
              <AtomLogo size={84} spin={false} />
            </div>
            <h2 id={titleId} className="t-display mt-4">
              <span className="text-grad">Axion — prévia web</span>
            </h2>
            <p className="t-body mt-2" style={{ color: "var(--mut)" }}>
              Esta é a página pública do projeto — aqui não roda o app completo, que precisa do
              <strong style={{ color: "var(--c-text)" }}> axiond</strong> rodando no seu dispositivo
              (Termux, Linux ou Windows nativo).
            </p>
            <p className="t-sm mt-2" style={{ color: "var(--mut)" }}>
              O que dá pra fazer agora:
            </p>
            <a
              href={`${BASE}/playground/`}
              className="btn btn-primary mt-4 w-full"
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px", height: "44px" }}
            >
              Testar no Playground — sem conta
            </a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-ghost mt-2 w-full" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: "40px" }}>
              Ver no GitHub · instalar de verdade
            </a>
          </Glass>
        </div>
      </div>
    );
  }

  return (
    <div
      className="scrim grid place-items-center p-4"
      style={{ zIndex: 100, backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="w-[min(92vw,390px)] p-8 text-center"
        style={{ outline: "none" }}
      >
        <Glass radius={28} rim={14} blur={22} className="p-8 text-center" style={{ animation: "ax-pop .5s cubic-bezier(.18,1.2,.3,1) both" }}>
          <div className="mx-auto w-fit" style={{ animation: "ax-floaty 5s ease-in-out infinite" }}>
            <AtomLogo size={84} spin={false} />
          </div>
          <h2 id={titleId} className="t-display mt-4">
            <span className="text-grad">Axion</span>
          </h2>
          <p className="t-body mt-2" style={{ color: "var(--mut)" }}>
            Entre com o usuário e a senha criados no servidor.
            <br />
            No Termux: bash COLD.sh --add-user seu-nome
          </p>
          <form onSubmit={go}>
            <input
              id="gateUser"
              type="text"
              placeholder="usuário"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={user}
              onChange={(e) => setUser(e.target.value)}
              aria-label="Usuário"
              className="input mt-5"
            />
            <input
              id="gatePass"
              type="password"
              placeholder="senha"
              autoComplete="current-password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              aria-label="Senha"
              aria-invalid={Boolean(err)}
              className="input mt-2"
            />
            <button type="submit" disabled={busy || !user.trim() || !pass} className="btn btn-primary mt-3 w-full">
              {busy ? "entrando…" : "Entrar"}
            </button>
          </form>
          <div role="alert" className="mt-2 min-h-[15px] text-[12.5px]" style={{ color: "var(--red)" }}>
            {err}
          </div>
        </Glass>
      </div>
    </div>
  );
}
