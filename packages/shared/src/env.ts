import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

/**
 * Server-only environment loader. Do NOT import from client components:
 * it touches the filesystem to read Docker secrets.
 *
 * Resolution order for a secret:
 *   1. `${NAME}_FILE` env var pointing at a file (Docker convention, e.g. POSTGRES_PASSWORD_FILE)
 *   2. `/run/secrets/<name>` (Docker Swarm/Compose default mount)
 *   3. the plain env var (`POSTGRES_PASSWORD`) — local `bun dev` with `.env`
 */
export function readSecretOrEnv(
  secretFileEnvKey: string,
  directEnvKey: string,
  defaultSecretPath?: string,
): string | undefined {
  const candidates = [process.env[secretFileEnvKey], defaultSecretPath].filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  for (const path of candidates) {
    try {
      if (existsSync(path)) {
        const value = readFileSync(path, "utf8").trim();
        if (value) return value;
      }
    } catch {
      // unreadable secret file: fall through to the next candidate
    }
  }
  const direct = process.env[directEnvKey];
  return direct && direct.length > 0 ? direct : undefined;
}

/**
 * PostgreSQL connection string.
 * Docker: built from /run/secrets/postgres_password + POSTGRES_USER/DB/HOST/PORT.
 * Local: DATABASE_URL from `.env`.
 */
export function resolveDatabaseUrl(): string {
  const secret = readSecretOrEnv("POSTGRES_PASSWORD_FILE", "__NO_DIRECT__", "/run/secrets/postgres_password");
  if (secret) {
    const user = process.env.POSTGRES_USER ?? "travelncz";
    const db = process.env.POSTGRES_DB ?? "travelapp";
    const host = process.env.POSTGRES_HOST ?? "postgres";
    const port = process.env.POSTGRES_PORT ?? "5432";
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(secret)}@${host}:${port}/${db}`;
  }
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const password = process.env.POSTGRES_PASSWORD;
  if (password) {
    const user = process.env.POSTGRES_USER ?? "travelncz";
    const db = process.env.POSTGRES_DB ?? "travelapp";
    const host = process.env.POSTGRES_HOST ?? "localhost";
    const port = process.env.POSTGRES_PORT ?? "5432";
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${db}`;
  }
  throw new Error(
    "Database is not configured: set DATABASE_URL (local) or mount /run/secrets/postgres_password (Docker).",
  );
}

const boolish = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => v === true || v === "true" || v === "1");

const csv = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const baseSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET_NAME: z.string().default("tourism-media"),
  NEXT_PUBLIC_R2_PUBLIC_URL: optionalString,
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalString,
  OTEL_SERVICE_NAME: optionalString,
});

const apiSchema = baseSchema.extend({
  API_PORT: z.coerce.number().int().positive().default(4520),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  API_ORIGIN: z.url().default("http://localhost:4520"),
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  ADMIN_EMAILS: csv,
  DEV_AUTH_BYPASS: boolish,
});

const workerSchema = baseSchema.extend({
  CLAMAV_HOST: z.string().default("clamav"),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  CLAMAV_BYPASS_DEV: boolish,
  AI_BASE_URL: z.url().default("https://generativelanguage.googleapis.com/v1beta/openai"),
  AI_API_KEY: optionalString,
  AI_MODEL: z.string().default("gemini-2.5-flash"),
});

export type ApiEnv = z.infer<typeof apiSchema> & { DATABASE_URL: string; isProduction: boolean; devAuthEnabled: boolean };
export type WorkerEnv = z.infer<typeof workerSchema> & { DATABASE_URL: string; isProduction: boolean; clamavBypass: boolean };

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
}

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = apiSchema.safeParse(source);
  if (!parsed.success) throw new Error(`Invalid API environment:\n${formatIssues(parsed.error)}`);
  const isProduction = parsed.data.NODE_ENV === "production";
  return {
    ...parsed.data,
    DATABASE_URL: resolveDatabaseUrl(),
    isProduction,
    // Mock login can never be enabled in production, whatever the env says.
    devAuthEnabled: !isProduction && parsed.data.DEV_AUTH_BYPASS,
  };
}

export function loadWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  const parsed = workerSchema.safeParse(source);
  if (!parsed.success) throw new Error(`Invalid worker environment:\n${formatIssues(parsed.error)}`);
  const isProduction = parsed.data.NODE_ENV === "production";
  return {
    ...parsed.data,
    DATABASE_URL: resolveDatabaseUrl(),
    isProduction,
    clamavBypass: !isProduction && parsed.data.CLAMAV_BYPASS_DEV,
  };
}

export function isR2Configured(env: {
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
}): boolean {
  return Boolean(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY);
}
