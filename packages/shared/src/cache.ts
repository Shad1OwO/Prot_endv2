import { REDIS_KEYS } from "./keys";

/**
 * The minimal Redis surface both apps/api and apps/worker need for cache
 * invalidation. Kept dependency-free so it can live in the shared package.
 */
export interface CacheInvalidator {
  del(keys: string[]): Promise<number>;
  scanKeys(pattern: string): Promise<string[]>;
}

export interface CacheInvalidation {
  keys?: string[];
  patterns?: string[];
}

/** Every cached list that depends on approved places or public trips. */
export const CONTENT_CACHE_INVALIDATION: Required<CacheInvalidation> = {
  keys: [REDIS_KEYS.geographyTree, REDIS_KEYS.homeHighlights],
  patterns: [REDIS_KEYS.provinceHubPattern],
};

export async function invalidateCaches(store: CacheInvalidator, inv: CacheInvalidation): Promise<number> {
  const keys = new Set(inv.keys ?? []);
  for (const pattern of inv.patterns ?? []) {
    for (const key of await store.scanKeys(pattern)) keys.add(key);
  }
  if (keys.size === 0) return 0;
  return store.del([...keys]);
}
