"use client";

// ErrorBoundary raiz: loga o erro real de runtime/hidratação no lugar do
// "Application error" genérico do Next.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (typeof window !== "undefined") {
    (window as unknown as { __axErr?: string }).__axErr =
      error.message + "\nSTACK: " + (error.stack || "").slice(0, 600);
  }
  return (
    <html lang="pt-BR">
      <body style={{ background: "#050810", color: "#eaf1ff", fontFamily: "monospace", padding: 24 }}>
        <h2>algo quebrou (global-error)</h2>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{error.message}</pre>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, opacity: 0.7 }}>{error.stack?.slice(0, 1200)}</pre>
        <button onClick={reset} style={{ padding: "8px 16px", background: "#2f7bff", color: "#fff", border: 0, borderRadius: 8 }}>
          tentar de novo
        </button>
      </body>
    </html>
  );
}
