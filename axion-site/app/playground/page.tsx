import type { Metadata } from "next";
import PlaygroundApp from "@/components/playground/PlaygroundApp";

/**
 * /playground — prévia pública do Axion (GitHub Pages).
 * Estático de verdade: sem conta, sem servidor. Modo Demo responde sozinho;
 * modo "Sua chave" conecta uma API key (OpenAI-compatible) direto do navegador.
 */
export const metadata: Metadata = {
  title: "Axion Playground — teste sem conta",
  description:
    "Prévia pública do Axion: converse na demo (nada sai do seu navegador) ou conecte sua própria API key OpenAI-compatible. O Axion de verdade roda local no seu dispositivo.",
  icons: { icon: "/logo.svg" },
};

export default function PlaygroundPage() {
  return <PlaygroundApp />;
}
