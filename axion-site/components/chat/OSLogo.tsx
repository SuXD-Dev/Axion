"use client";
/**
 * Logo do sistema onde o Axion está rodando — aparece ao lado do átomo no modo Work
 * (v0.16). Tux para Linux (Termux é Linux — e o Axion mora nele), maçã para macOS,
 * casinha/janela para Windows e o diabinho guloso (Beastie) para *BSD.
 * Desenhados à mão em SVG primitives (sem PNG, sem CDN — segue o padrão do AtomLogo).
 */
export type OS = "linux" | "mac" | "win" | "bsd";

export function detectOS(serverOS?: string | null): OS {
  const s = (serverOS || "") + " " + (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/FreeBSD|OpenBSD|NetBSD|DragonFly/i.test(s)) return "bsd";
  if (/Windows|Win64|Win32/i.test(s) && !/Windows Phone/i.test(s)) return "win";
  if (/Mac OS X|Macintosh/i.test(s)) return "mac";
  return "linux"; // Android/Termux/Tux — cai no pinguim por padrão
}

const NAME: Record<OS, string> = {
  linux: "Linux (Termux)",
  mac: "macOS",
  win: "Windows",
  bsd: "BSD",
};

export function osName(os: OS): string {
  return NAME[os];
}

/** 18px por padrão; cores seguem o tema (var(--c-*)) */
export function OSLogo({ os, size = 18 }: { os: OS; size?: number }) {
  if (os === "win") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label={NAME.win} role="img">
        <path
          fill="currentColor"
          d="M0 3.449 9.75 2.1v9.451H0Zm10.971-9.417L24 0v11.4H10.971ZM0 12.6h9.75v9.451L0 20.699Zm10.971-.09H24V24l-12.9-1.807Z"
        />
      </svg>
    );
  }
  if (os === "mac") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label={NAME.mac} role="img">
        <path
          fill="currentColor"
          d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.56-1.702"
        />
      </svg>
    );
  }
  if (os === "bsd") {
    // o diabinho guloso (Beastie): cara redonda, chifrinhos e sorriso
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label={NAME.bsd} role="img">
        <path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" d="M7.4 5.2 4.6 2.2l1.1 4.1" />
        <path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" d="M16.6 5.2l2.8-3-.4 4.2" />
        <circle cx="12" cy="13.2" r="8" fill="currentColor" opacity="0.16" />
        <circle cx="12" cy="13.2" r="8" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="9" cy="11.6" r="1.4" fill="currentColor" />
        <circle cx="15" cy="11.6" r="1.4" fill="currentColor" />
        <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M8.4 15.6c1.1 1.6 2.2 2.3 3.6 2.3s2.5-.7 3.6-2.3" />
        <path fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="M13.4 17.9l.9 1.9M10.6 17.9l-.9 1.9" opacity="0.7" />
      </svg>
    );
  }
  // linux: o Tux — corpo, barriga, bico e pés
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label={NAME.linux} role="img">
      <ellipse cx="12" cy="12.6" rx="7.2" ry="9" fill="currentColor" />
      <ellipse cx="12" cy="15.4" rx="4.6" ry="5.6" fill="var(--c-bg, #fff)" />
      <circle cx="9.6" cy="8.4" r="1.5" fill="var(--c-bg, #fff)" />
      <circle cx="14.4" cy="8.4" r="1.5" fill="var(--c-bg, #fff)" />
      <circle cx="9.9" cy="8.5" r="0.7" fill="currentColor" />
      <circle cx="14.1" cy="8.5" r="0.7" fill="currentColor" />
      <path d="M10 10.6c.9 1.3 3.1 1.3 4 0l1.2 1.2c-1.4 1.7-5 1.7-6.4 0Z" fill="#f5a623" />
      <ellipse cx="8.4" cy="21.2" rx="3.4" ry="1.5" fill="#f5a623" />
      <ellipse cx="15.6" cy="21.2" rx="3.4" ry="1.5" fill="#f5a623" />
    </svg>
  );
}
