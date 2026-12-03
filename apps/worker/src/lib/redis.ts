import { Redis } from "ioredis";
import type { CacheInvalidator } from "@tourism/shared";

/** BullMQ workers require maxRetriesPerRequest = null on their connection. */
export function createWorkerRedis(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: true });
}

export interface ResultStore extends CacheInvalidator {
  setEx(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export function ioredisResultStore(redis: Redis): ResultStore {
  return {
    async setEx(key, value, ttlSeconds) {
      await redis.set(key, value, "EX", ttlSeconds);
    },
    async del(keys) {
      return keys.length === 0 ? 0 : redis.del(...keys);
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
  };
}
