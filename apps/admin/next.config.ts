import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const bffBaseUrl = (process.env.BFF_BASE_URL ?? "http://localhost:3002").replace(
  /\/$/u,
  "",
);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/api/bff/:path*", destination: `${bffBaseUrl}/:path*` },
    ];
  },
  transpilePackages: ["@avenly-ia/public-api-contract"],
  // A folha de estilo vem de apps/frontend, fora desta pasta.
  turbopack: { root: fileURLToPath(new URL("../..", import.meta.url)) },
};

export default nextConfig;
