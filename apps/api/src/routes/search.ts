import { Elysia } from "elysia";
import {
  and,
  desc,
  eq,
  inArray,
  or,
  placeCardFields,
  places,
  provinces,
  regions,
  sql,
  toPlaceCard,
  topTrendingTrips,
  trips,
  type Database,
  type SQL,
} from "@tourism/db";
import { analyzeSearchQuery, searchQuerySchema, type SearchQuery, type SearchResultDTO } from "@tourism/shared";
import type { AppDeps } from "../context";
import { placeScope } from "../lib/scope";

/** Escapes LIKE wildcards so user input is always matched literally. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Builds the relevance expression + match predicate for one analyzed query.
 *
 *  - Thai has no word breaks and trigram support for Thai depends on the DB
 *    locale, so substring ILIKE on name/description/tags is the primary signal.
 *  - pg_trgm similarity rescues English typos ("chaing mai temple").
 *  - Thai synonyms boost (not filter) categories and tags: "ทะเล" ranks beaches
 *    first, but a restaurant called "ครัวทะเล" still appears.
 *  - A province named in the query ("คาเฟ่เชียงใหม่") becomes a hard filter.
 */
export function buildSearchSql(q: SearchQuery) {
  const analyzed = analyzeSearchQuery(q.q);
  const raw = analyzed.normalized;
  const free = analyzed.freeText;
  const rawLike = likePattern(raw);
  const freeLike = free ? likePattern(free) : null;
  const tagsText = sql`array_to_string(${places.tags}, ' ')`;

  const textMatchers: SQL[] = [
    sql`${places.nameTh} ILIKE ${rawLike}`,
    sql`coalesce(${places.nameEn}, '') ILIKE ${rawLike}`,
    sql`${tagsText} ILIKE ${rawLike}`,
    sql`${places.descriptionTh} ILIKE ${rawLike}`,
    sql`similarity(coalesce(${places.nameEn}, ''), ${raw}) > 0.3`,
  ];
  if (freeLike) {
    textMatchers.push(
      sql`${places.nameTh} ILIKE ${freeLike}`,
      sql`coalesce(${places.nameEn}, '') ILIKE ${freeLike}`,
      sql`${tagsText} ILIKE ${freeLike}`,
      sql`${places.descriptionTh} ILIKE ${freeLike}`,
      sql`${places.districtName} ILIKE ${freeLike}`,
    );
  }
  const synonymMatchers: SQL[] = [];
  if (analyzed.categories.length > 0) synonymMatchers.push(inArray(places.category, analyzed.categories));
  if (analyzed.tags.length > 0) synonymMatchers.push(sql`${places.tags} && ${sql.param(analyzed.tags)}::text[]`);

  const provinceSlugs = q.provinceSlug ? [q.provinceSlug] : analyzed.provinces.map((p) => p.slug);
  const provinceOnly = analyzed.provinces.length > 0 && !free && synonymMatchers.length === 0;

  const match = provinceOnly ? undefined : or(...textMatchers, ...synonymMatchers);
  const where = and(
    placeScope({ category: q.category }),
    provinceSlugs.length > 0
      ? sql`${places.provinceId} IN (SELECT ${provinces.id} FROM ${provinces} WHERE ${inArray(provinces.slug, provinceSlugs)})`
      : undefined,
    match,
  );

  const catBoost =
    analyzed.categories.length > 0 ? sql`CASE WHEN ${inArray(places.category, analyzed.categories)} THEN 2.0 ELSE 0 END` : sql`0`;
  const tagBoost =
    analyzed.tags.length > 0 ? sql`CASE WHEN ${places.tags} && ${sql.param(analyzed.tags)}::text[] THEN 2.0 ELSE 0 END` : sql`0`;
  const nameBoost = sql`CASE WHEN ${places.nameTh} ILIKE ${rawLike} OR coalesce(${places.nameEn}, '') ILIKE ${rawLike} THEN 5.0 ELSE 0 END`;
  const freeBoost = freeLike
    ? sql`CASE WHEN ${places.nameTh} ILIKE ${freeLike} OR coalesce(${places.nameEn}, '') ILIKE ${freeLike} THEN 4.0
            WHEN ${tagsText} ILIKE ${freeLike} THEN 2.0
            WHEN ${places.descriptionTh} ILIKE ${freeLike} THEN 1.0 ELSE 0 END`
    : sql`0`;
  const relevance = sql<number>`round((${nameBoost} + ${freeBoost} + ${catBoost} + ${tagBoost}
    + 3.0 * greatest(similarity(${places.nameTh}, ${raw}), similarity(coalesce(${places.nameEn}, ''), ${raw}))
    + 0.1 * ln(1 + ${places.popularityScore}))::numeric, 3)::float8`;

  const tripText = free || raw;
  const tripWhere = or(
    sql`${trips.title} ILIKE ${likePattern(tripText)}`,
    sql`coalesce(${trips.summaryReview}, '') ILIKE ${likePattern(tripText)}`,
    analyzed.provinces.length > 0 ? inArray(provinces.slug, analyzed.provinces.map((p) => p.slug)) : undefined,
  );
  return { analyzed, where, relevance, tripWhere, provinceSlugs };
}

export async function runSearch(db: Database, q: SearchQuery): Promise<SearchResultDTO> {
  const { analyzed, where, relevance, tripWhere, provinceSlugs } = buildSearchSql(q);
  const placeRows = await db
    .select({ ...placeCardFields, relevance })
    .from(places)
    .innerJoin(provinces, eq(places.provinceId, provinces.id))
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .where(where)
    .orderBy(desc(relevance), desc(places.popularityScore))
    .limit(q.limit);
  const tripScope = provinceSlugs.length > 0 && q.provinceSlug ? eq(provinces.slug, q.provinceSlug) : undefined;
  const tripsFound = await topTrendingTrips(db, 6, and(tripWhere, tripScope));

  return {
    query: q.q,
    interpreted: {
      categories: analyzed.categories,
      provinces: analyzed.provinces.map((p) => ({ slug: p.slug, nameTh: p.nameTh })),
      freeText: analyzed.freeText,
    },
    places: placeRows.map((r) => ({ ...toPlaceCard(r), relevance: Number(r.relevance) })),
    trips: tripsFound,
  };
}

export function searchRoutes(deps: Pick<AppDeps, "db">) {
  return new Elysia({ prefix: "/api/v1" }).get("/search", ({ query }) => runSearch(deps.db, query), {
    query: searchQuerySchema,
  });
}
