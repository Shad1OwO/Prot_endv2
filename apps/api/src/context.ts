import type { Database } from "@tourism/db";
import type { JobQueues } from "./services/queues";
import type { MediaStorage } from "./services/r2";
import type { RedisStore } from "./services/redis";
import type { SessionStore } from "./services/sessions";
import type { Telemetry } from "./plugins/telemetry";

/** Settings the API reads at runtime (a subset of ApiEnv, so tests can build one inline). */
export interface ApiConfig {
  isProduction: boolean;
  devAuthEnabled: boolean;
  WEB_ORIGIN: string;
  API_ORIGIN: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Lower-cased. */
  ADMIN_EMAILS: string[];
  /** Public base URL of the R2 bucket (custom domain or r2.dev), without trailing slash. */
  R2_PUBLIC_URL?: string;
}

export type HttpFetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Everything a route needs, injected once by createApp(). */
export interface AppDeps {
  config: ApiConfig;
  db: Database;
  redis: RedisStore;
  sessions: SessionStore;
  queues: JobQueues;
  storage: MediaStorage;
  telemetry: Telemetry;
  /** Outbound HTTP (Google OAuth). Injectable for tests. */
  fetch: HttpFetch;
  now?: () => Date;
}
