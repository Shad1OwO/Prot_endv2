import { recomputePlacePopularity, recomputeTripTrending, syncPlaceInclusionCounts, type Database } from "@tourism/db";
import { REDIS_KEYS, invalidateCaches, type TrendingSyncJobData } from "@tourism/shared";
import type { ResultStore } from "../lib/redis";

/** Every 15 minutes: trip trending decays with age, so scores must be refreshed even without new engagement. */
export const TRENDING_SYNC_EVERY_MS = 15 * 60 * 1000;

export async function processTrendingSync(deps: { db: Database; cache: ResultStore }, data: TrendingSyncJobData) {
  const started = Date.now();
  const result = await deps.db.transaction(async (tx) => {
    await syncPlaceInclusionCounts(tx);
    const placesUpdated = await recomputePlacePopularity(tx);
    const tripsUpdated = await recomputeTripTrending(tx);
    return { placesUpdated, tripsUpdated };
  });
  await invalidateCaches(deps.cache, { keys: [REDIS_KEYS.homeHighlights], patterns: [REDIS_KEYS.provinceHubPattern] });
  console.log(`[trending-sync] ${data.reason}: ${result.placesUpdated} places, ${result.tripsUpdated} trips in ${Date.now() - started} ms`);
  return result;
}
