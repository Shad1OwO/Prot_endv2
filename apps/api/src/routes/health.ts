import { Elysia } from "elysia";
import { sql } from "@tourism/db";
import type { AppDeps } from "../context";

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function healthRoutes(deps: Pick<AppDeps, "db" | "redis" | "telemetry">) {
  return new Elysia().get("/api/healthz", async ({ set }) => {
    const [dbUp, redisUp] = await Promise.all([
      withTimeout(deps.db.execute(sql`select 1`), 2000).then(
        () => true,
        () => false,
      ),
      withTimeout(deps.redis.ping(), 2000).catch(() => false),
    ]);
    deps.telemetry.setDependencyUp("postgres", dbUp);
    deps.telemetry.setDependencyUp("redis", redisUp);
    const ok = dbUp && redisUp;
    set.status = ok ? 200 : 503;
    set.headers["cache-control"] = "no-store";
    return { ok, db: dbUp ? ("up" as const) : ("down" as const), redis: redisUp ? ("up" as const) : ("down" as const) };
  });
}
