/**
 * Popularity & trending — derived ONLY from real engagement rows/counters
 * (likes, trip inclusions, clones, views). No hand-tuned "featured" flags.
 *
 *   place.popularity_score = 3·likes + 5·trip_inclusions + ln(1 + views)
 *   trip.trending_score    = (3·likes + 5·clones + ln(1 + views)) / (age_days + 2)^1.3
 *
 * The gravity term lets new public trips surface while engagement keeps old ones alive.
 */
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { places, trips } from "../schema";
import { selectPlaceCards, selectTripCards, toPlaceCard, toTripCard } from "./cards";

export const PLACE_POPULARITY_SQL: SQL<number> = sql<number>`(3.0 * ${places.likesCount} + 5.0 * ${places.tripInclusionsCount} + ln(1 + ${places.viewsCount}))`;

export const TRIP_TRENDING_SQL: SQL<number> = sql<number>`CASE WHEN ${trips.visibility} = 'public' THEN
  (3.0 * ${trips.likesCount} + 5.0 * ${trips.clonesCount} + ln(1 + ${trips.viewsCount}))
  / power(GREATEST(EXTRACT(EPOCH FROM (now() - coalesce(${trips.publishedAt}, ${trips.createdAt}))) / 86400.0, 0) + 2, 1.3)
  ELSE 0 END`;

/** Same formula in TS, for unit tests and the API's optimistic responses. */
export function placePopularity(likes: number, inclusions: number, views: number): number {
  return 3 * likes + 5 * inclusions + Math.log(1 + views);
}

export function tripTrending(likes: number, clones: number, views: number, ageDays: number): number {
  return (3 * likes + 5 * clones + Math.log(1 + views)) / Math.pow(Math.max(ageDays, 0) + 2, 1.3);
}

/** Recompute `trip_inclusions_count` from trip_items for the given places (or all). */
export async function syncPlaceInclusionCounts(db: DbOrTx, placeIds?: string[]): Promise<void> {
  if (placeIds && placeIds.length === 0) return;
  const filter = placeIds
    ? sql`WHERE p.id IN (${sql.join(
        placeIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`
    : sql``;
  await db.execute(sql`
    UPDATE places p
    SET trip_inclusions_count = (SELECT count(DISTINCT ti.trip_id)::int FROM trip_items ti WHERE ti.place_id = p.id),
        popularity_score = 3.0 * p.likes_count
          + 5.0 * (SELECT count(DISTINCT ti.trip_id) FROM trip_items ti WHERE ti.place_id = p.id)
          + ln(1 + p.views_count)
    ${filter}
  `);
}

export async function recomputePlacePopularity(db: DbOrTx, placeId?: string): Promise<number> {
  const result = await db
    .update(places)
    .set({ popularityScore: PLACE_POPULARITY_SQL })
    .where(placeId ? eq(places.id, placeId) : undefined)
    .returning({ id: places.id });
  return result.length;
}

export async function recomputeTripTrending(db: DbOrTx, tripId?: string): Promise<number> {
  const result = await db
    .update(trips)
    .set({ trendingScore: TRIP_TRENDING_SQL })
    .where(tripId ? eq(trips.id, tripId) : undefined)
    .returning({ id: trips.id });
  return result.length;
}

export async function topPopularPlaces(db: DbOrTx, limit = 8, extra?: SQL) {
  const rows = await selectPlaceCards(db)
    .where(and(eq(places.status, "approved"), extra))
    .orderBy(desc(places.popularityScore), desc(places.likesCount), places.nameTh)
    .limit(limit);
  return rows.map((r) => toPlaceCard(r));
}

export async function topTrendingTrips(db: DbOrTx, limit = 6, extra?: SQL) {
  const rows = await selectTripCards(db)
    .where(and(eq(trips.visibility, "public"), extra))
    .orderBy(desc(trips.trendingScore), desc(trips.likesCount), desc(trips.publishedAt))
    .limit(limit);
  return rows.map(toTripCard);
}
