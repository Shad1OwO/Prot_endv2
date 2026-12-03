import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

function origin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Browser-visible origins, baked in at build time from NEXT_PUBLIC_* build args. */
const apiOrigin = origin(process.env.NEXT_PUBLIC_API_ORIGIN);
const r2Origin = origin(process.env.NEXT_PUBLIC_R2_PUBLIC_URL);
const WIKIMEDIA = ["https://upload.wikimedia.org", "https://thumb.wikimedia.org"];

/**
 * CSP built from the deployment's own origins. In production the API shares the
 * web origin through the Cloudflare Tunnel (/api/* → api), so 'self' covers it;
 * an explicit NEXT_PUBLIC_API_ORIGIN (local dev on :4520) is added when it differs.
 * Presigned uploads PUT straight to R2's S3 endpoint.
 */
function contentSecurityPolicy(): string {
  const connect = ["'self'", apiOrigin, "https://*.r2.cloudflarestorage.com", isDev ? "ws://localhost:*" : null];
  const img = ["'self'", "blob:", "data:", ...WIKIMEDIA, r2Origin];
  const directives: Record<string, (string | null)[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", isDev ? "'unsafe-eval'" : null],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": img,
    "font-src": ["'self'"],
    "connect-src": connect,
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", apiOrigin, "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values.filter((v): v is string => Boolean(v)))].join(" ")}`)
    .join("; ");
  return isDev ? policy : `${policy}; upgrade-insecure-requests`;
}

const remotePatterns: URL[] = [new URL("https://upload.wikimedia.org/**"), new URL("https://thumb.wikimedia.org/**")];
if (r2Origin) remotePatterns.push(new URL(`${r2Origin}/**`));

const nextConfig: NextConfig = {
  output: "standalone",
  // Trace workspace packages (packages/shared) from the monorepo root.
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: { remotePatterns },
  turbopack: {
    root: path.join(import.meta.dirname, "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
