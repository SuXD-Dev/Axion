import path from "node:path";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // v0.10: STATIC EXPORT — o axiond (C++) serve tudo sozinho em todas as
  // portas/IPs. Sem Node em produção: os .html/.js saem de out/ direto pro
  // binário C++, com SSE e terminal PTY vindos do mesmo origin.
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
  webpack: (config) => {
    config.resolve.alias["@"] = path.resolve(process.cwd());
    return config;
  },
};

export default nextConfig;
