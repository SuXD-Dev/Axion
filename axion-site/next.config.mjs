import path from "node:path";

/**
 * NEXT_PUBLIC_BASE_PATH: só no deploy do GitHub Pages (workflow pages.yml seta
 * "/Axion"). No produto (axiond servindo out/ na raiz) fica vazio e nada muda.
 * Com basePath ligado, trailingSlash vai pra true pra casar com o servidor do
 * Pages (que resolve diretório → index.html).
 */
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // v0.10: STATIC EXPORT — o axiond (C++) serve tudo sozinho em todas as
  // portas/IPs. Sem Node em produção: os .html/.js saem de out/ direto pro
  // binário C++, com SSE e terminal PTY vindos do mesmo origin.
  output: "export",
  trailingSlash: BASE_PATH ? true : false,
  basePath: BASE_PATH || undefined,
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
  webpack: (config) => {
    config.resolve.alias["@"] = path.resolve(process.cwd());
    return config;
  },
};

export default nextConfig;
