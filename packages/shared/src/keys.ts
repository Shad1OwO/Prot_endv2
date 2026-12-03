/**
 * Redis key + queue name contract shared by apps/api and apps/worker.
 * Changing a key here changes it on both sides.
 */
export const REDIS_KEYS = {
  session: (sessionId: string) => `sess:${sessionId}`,
  userSessions: (userId: string) => `user:sessions:${userId}`,
  bannedUsers: "banned:users",
  geographyTree: "cache:geography:tree",
  provinceHub: (slug: string) => `cache:province:hub:${slug}`,
  provinceHubPattern: "cache:province:hub:*",
  homeHighlights: "cache:home:highlights",
  topPlaces: "top:places",
  topTrips: "top:trips",
  rateLimit: (bucket: string, ip: string) => `rl:${bucket}:${ip}`,
} as const;

export const CACHE_TTL_SECONDS = {
  geographyTree: 60 * 60,
  provinceHub: 10 * 60,
  homeHighlights: 5 * 60,
  session: 7 * 24 * 60 * 60,
} as const;

export const QUEUE_NAMES = {
  mediaScan: "media-scan",
  aiPlanner: "ai-planner",
  trendingSync: "trending-sync",
} as const;

export interface MediaScanJobData {
  mediaId: string;
}

export interface TrendingSyncJobData {
  reason: "scheduled" | "manual";
}

export interface AiPlanJobData {
  /** The same id is used as the BullMQ job id and in the Redis result key. */
  jobId: string;
  request: import("./schemas/requests").AIPlanRequest;
  requestedByUserId: string | null;
}
