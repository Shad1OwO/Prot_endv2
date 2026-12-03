import { Redis } from "ioredis";
import { invalidateCaches, type CacheInvalidation, type CacheInvalidator } from "@tourism/shared";

/**
 * The Redis operations the API uses, behind a narrow interface so routes and
 * plugins never depend on ioredis directly (tests use an in-memory store).
 */
export interface RedisStore extends CacheInvalidator {
  ping(): Promise<boolean>;
  get(key: string): Promise<string | null>;
  setEx(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Re-writes the value but keeps the remaining TTL. */
  setKeepTtl(key: string, value: string): Promise<boolean>;
  sAdd(key: string, member: string): Promise<void>;
  sRem(key: string, member: string): Promise<void>;
  sMembers(key: string): Promise<string[]>;
  sIsMember(key: string, member: string): Promise<boolean>;
  expire(key: string, ttlSeconds: number): Promise<void>;
  /**
   * Sliding-window counter: records one hit at `nowMs` and returns how many hits
   * (including this one) fall inside the window, plus the oldest hit timestamp.
   */
  slidingWindowHit(key: string, nowMs: number, windowMs: number): Promise<{ count: number; oldestMs: number }>;
}

export function createRedisClient(url: string): Redis {
  return new Redis(url, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false,
  });
}

export function ioredisStore(redis: Redis): RedisStore {
  return {
    async ping() {
      try {
        return (await redis.ping()) === "PONG";
      } catch {
        return false;
      }
    },
    get: (key) => redis.get(key),
    async setEx(key, value, ttlSeconds) {
      await redis.set(key, value, "EX", ttlSeconds);
    },
    async setKeepTtl(key, value) {
      return (await redis.set(key, value, "KEEPTTL", "XX")) === "OK";
    },
    async del(keys) {
      if (keys.length === 0) return 0;
      return redis.del(...keys);
    },
    async scanKeys(pattern) {
      const found: string[] = [];
      let cursor = "0";
      do {
        const [next, batch] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 200);
        cursor = next;
        found.push(...batch);
      } while (cursor !== "0");
      return found;
    },
    async sAdd(key, member) {
      await redis.sadd(key, member);
    },
    async sRem(key, member) {
      await redis.srem(key, member);
    },
    sMembers: (key) => redis.smembers(key),
    async sIsMember(key, member) {
      return (await redis.sismember(key, member)) === 1;
    },
    async expire(key, ttlSeconds) {
      await redis.expire(key, ttlSeconds);
    },
    async slidingWindowHit(key, nowMs, windowMs) {
      const member = `${nowMs}:${Math.random().toString(36).slice(2, 10)}`;
      const result = await redis
        .multi()
        .zremrangebyscore(key, 0, nowMs - windowMs)
        .zadd(key, nowMs, member)
        .zcard(key)
        .zrange(key, 0, 0, "WITHSCORES")
        .pexpire(key, windowMs)
        .exec();
      if (!result) throw new Error("rate limiter transaction aborted");
      const count = Number(result[2]?.[1] ?? 0);
      const oldest = result[3]?.[1] as string[] | undefined;
      return { count, oldestMs: oldest && oldest[1] ? Number(oldest[1]) : nowMs };
    },
  };
}

/** Cache-aside: returns the cached JSON value or loads, stores and returns it. */
export async function cached<T>(store: RedisStore, key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  try {
    const hit = await store.get(key);
    if (hit !== null) return JSON.parse(hit) as T;
  } catch {
    // Redis unavailable or corrupt entry: serve from the database.
  }
  const value = await load();
  try {
    await store.setEx(key, JSON.stringify(value), ttlSeconds);
  } catch {
    // Cache write failures must never fail the request.
  }
  return value;
}

export async function invalidate(store: RedisStore, inv: CacheInvalidation): Promise<void> {
  try {
    await invalidateCaches(store, inv);
  } catch (error) {
    console.error("[cache] invalidation failed", error);
  }
}
