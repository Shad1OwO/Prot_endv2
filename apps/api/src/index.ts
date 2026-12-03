import { createDb } from "@tourism/db";
import { loadApiEnv } from "@tourism/shared/env";
import { createApp } from "./app";
import { createTelemetry } from "./plugins/telemetry";
import { bullmqQueues } from "./services/queues";
import { r2Storage } from "./services/r2";
import { createRedisClient, ioredisStore } from "./services/redis";
import { SessionStore } from "./services/sessions";

const env = loadApiEnv();
const telemetry = createTelemetry({
  serviceName: env.OTEL_SERVICE_NAME ?? "tourism-api",
  otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});
const { db, close: closeDb } = createDb(env.DATABASE_URL, { max: 10 });
const redisClient = createRedisClient(env.REDIS_URL);
// BullMQ producers need their own connection (blocking commands must not share the request client).
const queueConnection = createRedisClient(env.REDIS_URL);
const redis = ioredisStore(redisClient);
const queues = bullmqQueues(queueConnection);

if (env.isProduction && env.DEV_AUTH_BYPASS) {
  console.warn("[api] DEV_AUTH_BYPASS is set but ignored because NODE_ENV=production");
}

const app = createApp({
  config: {
    isProduction: env.isProduction,
    devAuthEnabled: env.devAuthEnabled,
    WEB_ORIGIN: env.WEB_ORIGIN,
    API_ORIGIN: env.API_ORIGIN,
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    ADMIN_EMAILS: env.ADMIN_EMAILS,
    R2_PUBLIC_URL: env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/$/, ""),
  },
  db,
  redis,
  sessions: new SessionStore(redis),
  queues,
  storage: r2Storage(env),
  telemetry,
  fetch: (input, init) => fetch(input, init),
}).listen({ port: env.API_PORT, hostname: "0.0.0.0" });

console.log(`[api] listening on :${env.API_PORT} (${env.NODE_ENV}), web origin ${env.WEB_ORIGIN}`);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[api] ${signal} received, draining…`);
  const force = setTimeout(() => process.exit(1), 15_000);
  try {
    await app.stop();
    await queues.close();
    await Promise.allSettled([redisClient.quit(), queueConnection.quit()]);
    await closeDb();
    await telemetry.shutdown();
  } finally {
    clearTimeout(force);
    process.exit(0);
  }
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
