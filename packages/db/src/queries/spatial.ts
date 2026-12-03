import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import type { PlaceCategory } from "@tourism/shared";
import type { DbOrTx } from "../client";
import { places } from "../schema";
import { selectPlaceCardsWithDistance, toPlaceCard } from "./cards";

/**
 * `ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography` with lat/lng bound as
 * parameters (never string-interpolated). Note PostGIS takes (x = lng, y = lat).
 */
export function makePointGeography(lat: number, lng: number): SQL {
  return sql`ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography`;
}

/** Distance from `places.location` to the point, in km rounded to 2 dp. */
export function distanceKmSql(lat: number, lng: number): SQL<number> {
  return sql<number>`ROUND((ST_Distance(${places.location}, ${makePointGeography(lat, lng)}) / 1000.0)::numeric, 2)::float8`;
}

/** Index-assisted radius filter (uses places_location_gist_idx). */
export function withinRadiusSql(lat: number, lng: number, radiusKm: number): SQL {
  return sql`ST_DWithin(${places.location}, ${makePointGeography(lat, lng)}, ${radiusKm * 1000}::float8)`;
}

export interface NearPointQuery {
  lat: number;
  lng: number;
  radiusKm: number;
  category?: PlaceCategory;
  limit: number;
  offset: number;
  /** Extra filters (province, region…) AND-ed with the radius filter. */
  extra?: (SQL | undefined)[];
}

export function nearPointWhere(q: Pick<NearPointQuery, "lat" | "lng" | "radiusKm" | "category" | "extra">) {
  return and(
    eq(places.status, "approved"),
    q.category ? eq(places.category, q.category) : undefined,
    withinRadiusSql(q.lat, q.lng, q.radiusKm),
    ...(q.extra ?? []),
  );
}

/** Approved places within `radiusKm` of a point, nearest first, each with `distanceKm`. */
export async function findPlacesNearPoint(db: DbOrTx, q: NearPointQuery) {
  const where = nearPointWhere(q);
  const distance = distanceKmSql(q.lat, q.lng);
  const rows = await selectPlaceCardsWithDistance(db, distance)
    .where(where)
    .orderBy(asc(distance), asc(places.id))
    .limit(q.limit)
    .offset(q.offset);
  const [countRow] = await db.select({ total: sql<number>`count(*)::int` }).from(places).where(where);
  return { items: rows.map((r) => toPlaceCard(r, r.distanceKm)), total: countRow?.total ?? 0 };
}
