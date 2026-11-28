import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NO_FLASH_JS } from "@/lib/theme/prefs";

export const metadata: Metadata = {
  title: "Axion",
  description: "IA local no seu dispositivo — sem nuvem, com API key e agente de terminal.",
  icons: { icon: "/logo.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // notch/gesto do Android: as folhas e a top bar respeitam as áreas seguras
  viewportFit: "cover",
  // um só meta: o script anti-flash reescreve com o bg da paleta ativa
  themeColor: "#050810",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: o script abaixo muda style/data-* do <html> antes da hidratação
    <html lang="pt-BR" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* paleta escolhida aplicada ANTES da primeira pintura (sem flash do tema padrão) */}
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_JS }} />
        {children}
      </body>
    </html>
  );
}
