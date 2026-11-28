"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { AtomLogo } from "@/components/AtomLogo";
import { Glass } from "@/components/ui/Glass";
import { login } from "@/lib/api";

/** Portão de acesso — usuário e senha criados no servidor (axiond --add-user). */
export default function Gate({ onLogin }: { onLogin: (token: string, user: string) => Promise<void> }) {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  useEffect(() => {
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
