/**
 * Docker HEALTHCHECK for the api container (distroless-friendly: no curl/wget).
 * Exits 0 only when /api/healthz reports Postgres and Redis up.
 */
const port = process.env.API_PORT ?? "4520";
try {
  const res = await fetch(`http://127.0.0.1:${port}/api/healthz`, { signal: AbortSignal.timeout(4000) });
  process.exit(res.ok ? 0 : 1);
} catch {
  process.exit(1);
}
