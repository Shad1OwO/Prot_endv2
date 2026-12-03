/**
 * In-memory test doubles for the API's injected dependencies. They implement the
 * same interfaces as the production adapters, so routes run their real code.
 */
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@tourism/db/schema";
import type { Database } from "@tourism/db";
import type { AiPlanJobData, UserRole } from "@tourism/shared";
import { createApp } from "../src/app";
import type { ApiConfig, AppDeps, HttpFetch } from "../src/context";
import { createTelemetry } from "../src/plugins/telemetry";
import type { JobQueues, QueueJobState } from "../src/services/queues";
import type { MediaStorage } from "../src/services/r2";
import type { RedisStore } from "../src/services/redis";
import { SESSION_COOKIE, SessionStore } from "../src/services/sessions";

// ---------------------------------------------------------------- Redis
export class MemoryRedis implements RedisStore {
  readonly strings = new Map<string, { value: string; expiresAt: number | null }>();
  readonly sets = new Map<string, Set<string>>();
  readonly zsets = new Map<string, number[]>();
  available = true;

  private check() {
    if (!this.available) throw new Error("redis down");
  }
  private live(key: string) {
    const entry = this.strings.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.strings.delete(key);
      return undefined;
    }
    return entry;
  }
  async ping() {
    return this.available;
  }
  async get(key: string) {
    this.check();
    return this.live(key)?.value ?? null;
  }
  async setEx(key: string, value: string, ttlSeconds: number) {
    this.check();
    this.strings.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }
  async setKeepTtl(key: string, value: string) {
    this.check();
    const entry = this.live(key);
    if (!entry) return false;
    entry.value = value;
    return true;
  }
  async del(keys: string[]) {
    this.check();
    let n = 0;
    for (const k of keys) {
      if (this.strings.delete(k)) n++;
      if (this.sets.delete(k)) n++;
      if (this.zsets.delete(k)) n++;
    }
    return n;
  }
  async scanKeys(pattern: string) {
    this.check();
    const re = new RegExp(`^${pattern.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
    return [...this.strings.keys(), ...this.sets.keys()].filter((k) => re.test(k));
  }
  async sAdd(key: string, member: string) {
    this.check();
    if (!this.sets.has(key)) this.sets.set(key, new Set());
    this.sets.get(key)!.add(member);
  }
  async sRem(key: string, member: string) {
    this.check();
    this.sets.get(key)?.delete(member);
  }
  async sMembers(key: string) {
    this.check();
    return [...(this.sets.get(key) ?? [])];
  }
  async sIsMember(key: string, member: string) {
    this.check();
    return this.sets.get(key)?.has(member) ?? false;
  }
  async expire() {
    this.check();
  }
  async slidingWindowHit(key: string, nowMs: number, windowMs: number) {
    this.check();
    const hits = (this.zsets.get(key) ?? []).filter((t) => t > nowMs - windowMs);
    hits.push(nowMs);
    this.zsets.set(key, hits);
    return { count: hits.length, oldestMs: Math.min(...hits) };
  }
}

// ---------------------------------------------------------------- Postgres
export interface RecordedQuery {
  sql: string;
  params: unknown[];
}

/** Answers a query: array rows for drizzle's array mode, object rows otherwise. */
export type SqlResponder = (query: RecordedQuery) => { values?: unknown[][]; objects?: Record<string, unknown>[] } | undefined;

/**
 * A postgres.js-shaped client that records every statement drizzle sends and
 * replies from a responder (default: empty result sets).
 */
export function createFakeDb(responder: SqlResponder = () => undefined) {
  const queries: RecordedQuery[] = [];
  const client = {
    options: { parsers: {} as Record<string, unknown>, serializers: {} as Record<string, unknown> },
    unsafe(sql: string, params: unknown[] = []) {
      const q = { sql, params };
      queries.push(q);
      const answer = responder(q) ?? {};
      const objects = Promise.resolve(answer.objects ?? []);
      return {
        then: objects.then.bind(objects),
        values: () => Promise.resolve(answer.values ?? []),
      };
    },
    begin<T>(fn: (c: unknown) => Promise<T>) {
      return fn(client);
    },
    savepoint<T>(fn: (c: unknown) => Promise<T>) {
      return fn(client);
    },
  };
  const db = drizzle(client as never, { schema }) as unknown as Database;
  return { db, queries };
}

// ---------------------------------------------------------------- queues / storage
export class FakeQueues implements JobQueues {
  readonly mediaScans: string[] = [];
  readonly aiPlans: AiPlanJobData[] = [];
  readonly aiStates = new Map<string, QueueJobState>();
  async enqueueMediaScan(mediaId: string) {
    this.mediaScans.push(mediaId);
  }
  async enqueueAiPlan(data: AiPlanJobData) {
    this.aiPlans.push(data);
    this.aiStates.set(data.jobId, "queued");
  }
  async aiJobState(jobId: string) {
    return { state: this.aiStates.get(jobId) ?? ("missing" as const), failedReason: null };
  }
  async mediaScanCounts() {
    return { waiting: this.mediaScans.length, active: 0, failed: 0 };
  }
  async close() {}
}

export class FakeStorage implements MediaStorage {
  readonly configured = true;
  readonly deleted: string[] = [];
  async presignPut(key: string, mimeType: string) {
    return `https://r2.test/${key}?content-type=${encodeURIComponent(mimeType)}&X-Amz-Signature=test`;
  }
  async deleteObjects(keys: string[]) {
    this.deleted.push(...keys);
  }
}

// ---------------------------------------------------------------- app
export const TEST_CONFIG: ApiConfig = {
  isProduction: false,
  devAuthEnabled: false,
  WEB_ORIGIN: "http://localhost:3000",
  API_ORIGIN: "http://localhost:4520",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  ADMIN_EMAILS: ["admin@example.com"],
  R2_PUBLIC_URL: "https://media.example.com",
};

export function buildTestApp(overrides: { config?: Partial<ApiConfig>; responder?: SqlResponder; fetch?: HttpFetch } = {}) {
  const redis = new MemoryRedis();
  const { db, queries } = createFakeDb(overrides.responder);
  const queues = new FakeQueues();
  const storage = new FakeStorage();
  const sessions = new SessionStore(redis);
  const deps: AppDeps = {
    config: { ...TEST_CONFIG, ...overrides.config },
    db,
    redis,
    sessions,
    queues,
    storage,
    telemetry: createTelemetry({ serviceName: "tourism-api-test" }),
    fetch: overrides.fetch ?? (() => Promise.reject(new Error("network disabled in tests"))),
  };
  const app = createApp(deps);

  async function login(role: UserRole, opts: { banned?: boolean; userId?: string } = {}) {
    const userId = opts.userId ?? crypto.randomUUID();
    const sid = await sessions.create({ userId, role, email: `${role}-${userId.slice(0, 6)}@example.com` });
    if (opts.banned) await sessions.setBanned(userId, true);
    return { userId, sid, cookie: `${SESSION_COOKIE}=${sid}` };
  }

  function request(method: string, path: string, init: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set("cookie", init.cookie);
    if (init.body !== undefined) headers.set("content-type", "application/json");
    return app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
    );
  }

  return { app, deps, redis, queries, queues, storage, sessions, login, request };
}

// ---------------------------------------------------------------- scripted SQL answers
/** Orders an object's values like drizzle's `select()` of the whole table (array mode). */
export function rowFor(table: Parameters<typeof getTableColumns>[0], values: Record<string, unknown>): unknown[] {
  return Object.keys(getTableColumns(table)).map((key) => (key in values ? values[key] : null));
}

/** First matching rule answers; unmatched statements get empty results. */
export function scripted(rules: { match: RegExp; values?: unknown[][]; objects?: Record<string, unknown>[] }[]): SqlResponder {
  return ({ sql }) => {
    const rule = rules.find((r) => r.match.test(sql));
    return rule ? { values: rule.values, objects: rule.objects } : undefined;
  };
}
