import { REDIS_KEYS } from "@tourism/shared";
import type { RedisStore } from "../services/redis";

export interface RateLimitRule {
  bucket: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** AI planner: 10 requests / 10 minutes / client IP. */
export const AI_PLAN_RATE_LIMIT: RateLimitRule = { bucket: "ai-plan", limit: 10, windowSeconds: 600 };
/** Place proposals and uploads are cheap to abuse; keep a generous ceiling. */
export const UPLOAD_RATE_LIMIT: RateLimitRule = { bucket: "upload", limit: 60, windowSeconds: 600 };
export const PROPOSE_RATE_LIMIT: RateLimitRule = { bucket: "propose", limit: 20, windowSeconds: 3600 };

/**
 * The real client address. Behind Cloudflare Tunnel every request reaches the API
 * from cloudflared, so `cf-connecting-ip` is the only trustworthy source; the
 * socket address is used for direct (local/internal) traffic.
 */
export function clientIp(request: Request, socketAddress?: string | null): string {
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  return socketAddress && socketAddress.length > 0 ? socketAddress : "unknown";
}

/** Redis sorted-set sliding window. Fails open if Redis is unavailable. */
export async function hitRateLimit(redis: RedisStore, rule: RateLimitRule, ip: string, nowMs = Date.now()): Promise<RateLimitResult> {
  const windowMs = rule.windowSeconds * 1000;
  try {
    const { count, oldestMs } = await redis.slidingWindowHit(REDIS_KEYS.rateLimit(rule.bucket, ip), nowMs, windowMs);
    const allowed = count <= rule.limit;
    return {
      allowed,
      remaining: Math.max(0, rule.limit - count),
      retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((oldestMs + windowMs - nowMs) / 1000)),
    };
  } catch (error) {
    console.error("[rate-limit] redis unavailable, allowing request", error);
    return { allowed: true, remaining: rule.limit, retryAfterSeconds: 0 };
  }
}
