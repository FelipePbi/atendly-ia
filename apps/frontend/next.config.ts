import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const bffBaseUrl = normalizeBackendUrl(
  process.env.BFF_BASE_URL ?? "http://localhost:3002",
);

function normalizeBackendUrl(value: string): string {
  const trimmed = value.trim().replace(/\/$/, "");
  return /^https?:\/\//u.test(trimmed) ? trimmed : `http://${trimmed}`;
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            // Ninguém emoldura o app, e uma marcação injetada não muda a base
            // dos links, o destino dos formulários nem carrega plugin.
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=(), payment=()",
          },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/bff/:path*",
        destination: `${bffBaseUrl}/:path*`,
      },
    ];
  },
  transpilePackages: [
    "@avenly-ia/legal-contract",
    "@avenly-ia/public-api-contract",
  ],
  turbopack: {
    root: fileURLToPath(new URL("../..", import.meta.url)),
  },
};

export default nextConfig;
