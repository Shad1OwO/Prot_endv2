import { Elysia } from "elysia";
import { z } from "zod";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  places,
  provinces,
  regions,
  selectPlaceCards,
  sql,
  toPlaceCard,
  topPopularPlaces,
  topTrendingTrips,
  tripProvinces,
  trips,
  type Database,
} from "@tourism/db";
import {
  CACHE_TTL_SECONDS,
  PLACE_CATEGORIES,
  REDIS_KEYS,
  provincesInRegion,
  type GeographyTreeDTO,
  type HomeHighlightsDTO,
  type PlaceCardDTO,
  type PlaceCategory,
  type ProvinceHubDTO,
  type RegionNodeDTO,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError } from "../lib/http";
import { findProvinceBySlug } from "../lib/scope";
import { cached } from "../services/redis";

const approvedCountSql = sql<number>`(SELECT count(*)::int FROM ${places} WHERE ${places.provinceId} = ${provinces.id} AND ${places.status} = 'approved')`;

export async function loadGeographyTree(db: Database): Promise<GeographyTreeDTO> {
  const regionRows = await db.select().from(regions).orderBy(asc(regions.displayOrder));
  const provinceRows = await db
    .select({
      id: provinces.id,
      isoCode: provinces.isoCode,
      slug: provinces.slug,
      nameTh: provinces.nameTh,
      nameEn: provinces.nameEn,
      centerLat: provinces.centerLat,
      centerLng: provinces.centerLng,
      svgPathId: provinces.svgPathId,
      regionId: provinces.regionId,
      placeCount: approvedCountSql,
    })
    .from(provinces)
    .orderBy(asc(provinces.nameTh));

  const nodes: RegionNodeDTO[] = regionRows.map((r) => {
    const own = provinceRows
      .filter((p) => p.regionId === r.id)
      .map((p) => ({
        id: p.id,
        isoCode: p.isoCode,
        slug: p.slug,
        nameTh: p.nameTh,
        nameEn: p.nameEn,
        regionCode: r.code,
        centerLat: p.centerLat,
        centerLng: p.centerLng,
        svgPathId: p.svgPathId,
        placeCount: Number(p.placeCount),
      }));
    return {
      code: r.code,
      nameTh: r.nameTh,
      nameEn: r.nameEn,
      colorHex: r.colorHex,
      displayOrder: r.displayOrder,
      placeCount: own.reduce((sum, p) => sum + p.placeCount, 0),
      provinces: own,
    };
  });
  return {
    regions: nodes,
    totalPlaces: nodes.reduce((sum, r) => sum + r.placeCount, 0),
    totalProvinces: provinceRows.length,
  };
}

/** Public trips that list the province as primary or as one of their provinces. */
function tripTouchesProvince(provinceId: number) {
  return sql`(${trips.primaryProvinceId} = ${provinceId} OR ${exists(
    sql`SELECT 1 FROM ${tripProvinces} WHERE ${tripProvinces.tripId} = ${trips.id} AND ${tripProvinces.provinceId} = ${provinceId}`,
  )})`;
}

export async function loadProvinceHub(db: Database, slug: string): Promise<ProvinceHubDTO | null> {
  const province = await findProvinceBySlug(db, slug);
  if (!province) return null;

  const placeRows = await selectPlaceCards(db)
    .where(and(eq(places.provinceId, province.id), eq(places.status, "approved")))
    .orderBy(desc(places.popularityScore), asc(places.nameTh))
    .limit(300);
  const placesByCategory = Object.fromEntries(PLACE_CATEGORIES.map((c) => [c, [] as PlaceCardDTO[]])) as Record<
    PlaceCategory,
    PlaceCardDTO[]
  >;
  for (const row of placeRows) {
    const bucket = placesByCategory[row.category];
    if (bucket.length < 12) bucket.push(toPlaceCard(row));
  }

  const touches = tripTouchesProvince(province.id);
  const topTrips = await topTrendingTrips(db, 6, touches);
  const [tripStats] = await db
    .select({
      publicTripCount: sql<number>`count(*)::int`,
      avgDailyBudget: sql<number | null>`round(avg(${trips.totalBudget}::numeric / greatest(${trips.daysCount}, 1)))::int`,
    })
    .from(trips)
    .where(and(eq(trips.visibility, "public"), touches));

  const neighbours = provincesInRegion(province.regionCode)
    .filter((p) => p.slug !== province.slug)
    .slice(0, 8)
    .map((p) => ({ slug: p.slug, nameTh: p.nameTh }));

  return {
    province: {
      id: province.id,
      isoCode: province.isoCode,
      slug: province.slug,
      nameTh: province.nameTh,
      nameEn: province.nameEn,
      regionCode: province.regionCode,
      centerLat: province.centerLat,
      centerLng: province.centerLng,
      svgPathId: province.svgPathId,
      placeCount: placeRows.length,
      overviewTh: province.overviewTh,
      bestSeasonTh: province.bestSeasonTh,
      heroImageUrl: province.heroImageUrl,
      regionNameTh: province.regionNameTh,
      regionColorHex: province.regionColorHex,
    },
    placesByCategory,
    topTrips,
    stats: {
      placeCount: placeRows.length,
      publicTripCount: Number(tripStats?.publicTripCount ?? 0),
      avgDailyBudget: tripStats?.avgDailyBudget === null || tripStats?.avgDailyBudget === undefined ? null : Number(tripStats.avgDailyBudget),
    },
    neighbours,
  };
}

export async function loadHomeHighlights(db: Database): Promise<HomeHighlightsDTO> {
  const [popularPlaces, trendingTrips, [totals]] = await Promise.all([
    topPopularPlaces(db, 8),
    topTrendingTrips(db, 6),
    db
      .select({
        places: sql<number>`(SELECT count(*)::int FROM ${places} WHERE ${places.status} = 'approved')`,
        publicTrips: sql<number>`(SELECT count(*)::int FROM ${trips} WHERE ${trips.visibility} = 'public')`,
        provincesCovered: sql<number>`(SELECT count(DISTINCT ${places.provinceId})::int FROM ${places} WHERE ${places.status} = 'approved')`,
      })
      .from(sql`(SELECT 1) AS one`),
  ]);
  return {
    popularPlaces,
    trendingTrips,
    totals: {
      places: Number(totals?.places ?? 0),
      publicTrips: Number(totals?.publicTrips ?? 0),
      provincesCovered: Number(totals?.provincesCovered ?? 0),
    },
  };
}

export function geographyRoutes(deps: Pick<AppDeps, "db" | "redis">) {
  const { db, redis } = deps;
  return new Elysia({ prefix: "/api/v1" })
    .get("/geography/tree", () => cached(redis, REDIS_KEYS.geographyTree, CACHE_TTL_SECONDS.geographyTree, () => loadGeographyTree(db)))
    .get("/home", () => cached(redis, REDIS_KEYS.homeHighlights, CACHE_TTL_SECONDS.homeHighlights, () => loadHomeHighlights(db)))
    .get(
      "/provinces/:slug/hub",
      async ({ params, status }) => {
        const key = REDIS_KEYS.provinceHub(params.slug);
        const hit = await redis.get(key).catch(() => null);
        if (hit) return JSON.parse(hit) as ProvinceHubDTO;
        const hub = await loadProvinceHub(db, params.slug);
        if (!hub) return status(404, apiError("province_not_found", "ไม่พบจังหวัดนี้"));
        await redis.setEx(key, JSON.stringify(hub), CACHE_TTL_SECONDS.provinceHub).catch(() => undefined);
        return hub;
      },
      { params: z.object({ slug: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/) }) },
    );
}
