import { randomUUID } from "node:crypto";
import { CACHE_TTL_SECONDS, REDIS_KEYS, type UserRole } from "@tourism/shared";
import type { RedisStore } from "./redis";

/** What lives in Redis under `sess:{sid}`. */
export interface SessionData {
  userId: string;
  role: UserRole;
  email: string;
}

export const SESSION_COOKIE = "tourism_sid";
export const OAUTH_STATE_COOKIE = "oauth_state";

/**
 * Redis-backed sessions. `user:sessions:{userId}` indexes a user's live session
 * ids so a ban or role change takes effect on every device immediately.
 */
export class SessionStore {
  constructor(private readonly redis: RedisStore) {}

  async create(data: SessionData): Promise<string> {
    const sid = randomUUID();
    const ttl = CACHE_TTL_SECONDS.session;
    await this.redis.setEx(REDIS_KEYS.session(sid), JSON.stringify(data), ttl);
    await this.redis.sAdd(REDIS_KEYS.userSessions(data.userId), sid);
    await this.redis.expire(REDIS_KEYS.userSessions(data.userId), ttl);
    return sid;
  }

  async get(sid: string): Promise<SessionData | null> {
    if (!isSessionId(sid)) return null;
    const raw = await this.redis.get(REDIS_KEYS.session(sid));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<SessionData>;
      if (typeof parsed.userId !== "string" || typeof parsed.email !== "string") return null;
      if (parsed.role !== "member" && parsed.role !== "admin") return null;
      return { userId: parsed.userId, role: parsed.role, email: parsed.email };
    } catch {
      return null;
    }
  }

  async destroy(sid: string, userId?: string): Promise<void> {
    await this.redis.del([REDIS_KEYS.session(sid)]);
    if (userId) await this.redis.sRem(REDIS_KEYS.userSessions(userId), sid);
  }

  /** Logs a user out everywhere (used by bans). Returns the number of sessions removed. */
  async destroyAllForUser(userId: string): Promise<number> {
    const indexKey = REDIS_KEYS.userSessions(userId);
    const sids = await this.redis.sMembers(indexKey);
    await this.redis.del([...sids.map((sid) => REDIS_KEYS.session(sid)), indexKey]);
    return sids.length;
  }

  /** Rewrites the role inside every live session of a user, keeping each TTL. */
  async updateRoleForUser(userId: string, role: UserRole): Promise<number> {
    const indexKey = REDIS_KEYS.userSessions(userId);
    let updated = 0;
    for (const sid of await this.redis.sMembers(indexKey)) {
      const current = await this.get(sid);
      if (!current) {
        await this.redis.sRem(indexKey, sid);
        continue;
      }
      if (await this.redis.setKeepTtl(REDIS_KEYS.session(sid), JSON.stringify({ ...current, role }))) updated++;
    }
    return updated;
  }

  isBanned(userId: string): Promise<boolean> {
    return this.redis.sIsMember(REDIS_KEYS.bannedUsers, userId);
  }

  async setBanned(userId: string, banned: boolean): Promise<void> {
    if (banned) await this.redis.sAdd(REDIS_KEYS.bannedUsers, userId);
    else await this.redis.sRem(REDIS_KEYS.bannedUsers, userId);
  }
}

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID_RE.test(value);
}
