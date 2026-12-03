/**
 * Idempotent master seed: safe to run repeatedly (upserts by natural keys).
 *   bun run src/seed/index.ts            (local)
 *   docker compose exec api bun run packages/db/src/seed/index.ts
 *
 * Order: regions -> provinces -> demo community users -> places -> public trips
 * (+ items, provinces) -> clones -> likes -> derive all counters/scores from rows.
 */
import { eq, sql } from "drizzle-orm";
import { PROVINCES, REGIONS, PROVINCE_BY_SLUG } from "@tourism/shared";
import { createDb, type Tx } from "../client";
import { placeLikes, places, provinces, regions, tripItems, tripLikes, tripProvinces, trips, users } from "../schema";
import { recomputePlacePopularity, recomputeTripTrending, syncPlaceInclusionCounts } from "../queries/trending";
import {
  PLACE_IMAGES,
  PROVINCE_COPY,
  SEED_AUTHORS,
  SEED_CLONES,
  SEED_PLACES,
  SEED_PLACE_LIKES,
  SEED_TRIPS,
  SEED_TRIP_LIKES,
} from "./data";

const DAY_MS = 24 * 60 * 60 * 1000;

async function seedGeography(tx: Tx): Promise<Map<string, number>> {
  for (const r of REGIONS) {
    await tx
      .insert(regions)
      .values({ code: r.code, nameTh: r.nameTh, nameEn: r.nameEn, colorHex: r.colorHex, displayOrder: r.displayOrder })
      .onConflictDoUpdate({
        target: regions.code,
        set: { nameTh: r.nameTh, nameEn: r.nameEn, colorHex: r.colorHex, displayOrder: r.displayOrder },
      });
  }
  const regionRows = await tx.select({ id: regions.id, code: regions.code }).from(regions);
  const regionId = new Map(regionRows.map((r) => [r.code, r.id]));

  // Hero image = first verified place photo in the province (if any).
  const heroBySlug = new Map<string, string>();
  for (const p of SEED_PLACES) {
    const img = PLACE_IMAGES[p.slug];
    if (img && !heroBySlug.has(p.provinceSlug) && p.status !== "pending") heroBySlug.set(p.provinceSlug, img.url);
  }

  for (const p of PROVINCES) {
    const copy = PROVINCE_COPY[p.slug];
    if (!copy) throw new Error(`Missing province copy for ${p.slug}`);
    const values = {
      regionId: regionId.get(p.regionCode)!,
      isoCode: p.isoCode,
      nameTh: p.nameTh,
      nameEn: p.nameEn,
      slug: p.slug,
      svgPathId: p.svgPathId,
      centerLat: p.centerLat,
      centerLng: p.centerLng,
      heroImageUrl: heroBySlug.get(p.slug) ?? null,
      overviewTh: copy[0],
      bestSeasonTh: copy[1],
    };
    await tx
      .insert(provinces)
      .values(values)
      .onConflictDoUpdate({ target: provinces.isoCode, set: { ...values } });
  }
  const rows = await tx.select({ id: provinces.id, slug: provinces.slug }).from(provinces);
  return new Map(rows.map((r) => [r.slug, r.id]));
}

async function seedAuthors(tx: Tx): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const a of SEED_AUTHORS) {
    const [row] = await tx
      .insert(users)
      .values({ googleId: `seed:${a.key}`, email: a.email, name: a.name, role: "member" })
      .onConflictDoUpdate({ target: users.googleId, set: { name: a.name, email: a.email, updatedAt: new Date() } })
      .returning({ id: users.id });
    ids.set(a.key, row!.id);
  }
  return ids;
}

async function seedPlaces(tx: Tx, provinceIds: Map<string, number>, authorIds: Map<string, string>) {
  for (const p of SEED_PLACES) {
    const provinceId = provinceIds.get(p.provinceSlug);
    if (!provinceId) throw new Error(`Unknown province ${p.provinceSlug} for ${p.slug}`);
    const values = {
      provinceId,
      districtName: p.districtName,
      nameTh: p.nameTh,
      nameEn: p.nameEn,
      slug: p.slug,
      category: p.category,
      descriptionTh: p.descriptionTh,
      tags: p.tags,
      latitude: p.lat,
      longitude: p.lng,
      estimatedCostMin: p.costMin,
      estimatedCostMax: p.costMax,
      openingHours: p.openingHours ?? null,
      coverImageUrl: PLACE_IMAGES[p.slug]?.url ?? null,
      status: p.status ?? ("approved" as const),
      submittedByUserId: p.status === "pending" ? (authorIds.get("jay") ?? null) : null,
    };
    await tx
      .insert(places)
      .values(values)
      .onConflictDoUpdate({
        target: places.slug,
        set: {
          provinceId: values.provinceId,
          districtName: values.districtName,
          nameTh: values.nameTh,
          nameEn: values.nameEn,
          category: values.category,
          descriptionTh: values.descriptionTh,
          tags: values.tags,
          latitude: values.latitude,
          longitude: values.longitude,
          estimatedCostMin: values.estimatedCostMin,
          estimatedCostMax: values.estimatedCostMax,
          openingHours: values.openingHours,
          // Never overwrite a photo an admin/member uploaded later.
          coverImageUrl: sql`coalesce(${places.coverImageUrl}, ${values.coverImageUrl})`,
          updatedAt: new Date(),
        },
      });
  }
  const rows = await tx.select({ id: places.id, slug: places.slug }).from(places);
  return new Map(rows.map((r) => [r.slug, r.id]));
}

async function seedTrips(
  tx: Tx,
  provinceIds: Map<string, number>,
  authorIds: Map<string, string>,
  placeIds: Map<string, string>,
): Promise<Map<string, string>> {
  const tripIds = new Map<string, string>();
  for (const t of SEED_TRIPS) {
    const userId = authorIds.get(t.authorKey)!;
    const primaryProvinceId = provinceIds.get(t.primaryProvinceSlug)!;
    const firstImage = t.days
      .flat()
      .map((s) => PLACE_IMAGES[s.place]?.url)
      .find(Boolean);
    const publishedAt = new Date(Date.now() - t.publishedDaysAgo * DAY_MS);
    const values = {
      userId,
      primaryProvinceId,
      title: t.title,
      slug: t.slug,
      visibility: "public" as const,
      daysCount: t.daysCount,
      nightsCount: t.nightsCount,
      accommodationName: t.accommodationName,
      accommodationCost: t.accommodationCost,
      totalBudget: t.totalBudget,
      budgetBreakdown: t.budgetBreakdown,
      summaryReview: t.summaryReview,
      coverImageUrl: firstImage ?? null,
      publishedAt,
      createdAt: publishedAt,
    };
    const [row] = await tx
      .insert(trips)
      .values(values)
      .onConflictDoUpdate({
        target: trips.slug,
        set: { ...values, coverImageUrl: sql`coalesce(${trips.coverImageUrl}, ${values.coverImageUrl})`, updatedAt: new Date() },
      })
      .returning({ id: trips.id });
    const tripId = row!.id;
    tripIds.set(t.slug, tripId);

    await tx.delete(tripItems).where(eq(tripItems.tripId, tripId));
    const items = t.days.flatMap((stops, dayIndex) =>
      stops.map((s, i) => {
        const placeId = placeIds.get(s.place);
        if (!placeId) throw new Error(`Trip ${t.slug} references unknown place ${s.place}`);
        return {
          tripId,
          placeId,
          dayNumber: dayIndex + 1,
          sortOrder: i,
          visitNote: s.note ?? null,
          spentAmount: s.spent ?? null,
        };
      }),
    );
    if (items.length) await tx.insert(tripItems).values(items);

    await tx.delete(tripProvinces).where(eq(tripProvinces.tripId, tripId));
    const provinceSet = new Set<number>([primaryProvinceId]);
    for (const s of t.days.flat()) {
      const place = SEED_PLACES.find((p) => p.slug === s.place)!;
      provinceSet.add(provinceIds.get(place.provinceSlug)!);
    }
    await tx.insert(tripProvinces).values([...provinceSet].map((provinceId) => ({ tripId, provinceId })));
  }
  return tripIds;
}

async function seedClones(tx: Tx, authorIds: Map<string, string>, tripIds: Map<string, string>) {
  for (const c of SEED_CLONES) {
    const sourceId = tripIds.get(c.sourceSlug)!;
    const userId = authorIds.get(c.authorKey)!;
    const [source] = await tx.select().from(trips).where(eq(trips.id, sourceId));
    if (!source) continue;
    const slug = `${c.sourceSlug}-copy-${c.authorKey}`;
    const [row] = await tx
      .insert(trips)
      .values({
        userId,
        primaryProvinceId: source.primaryProvinceId,
        title: `${source.title} (สำเนาของฉัน)`,
        slug,
        visibility: "private",
        daysCount: source.daysCount,
        nightsCount: source.nightsCount,
        clonedFromTripId: source.id,
      })
      .onConflictDoUpdate({ target: trips.slug, set: { updatedAt: new Date() } })
      .returning({ id: trips.id });
    const cloneId = row!.id;
    await tx.delete(tripItems).where(eq(tripItems.tripId, cloneId));
    const srcItems = await tx.select().from(tripItems).where(eq(tripItems.tripId, source.id));
    if (srcItems.length) {
      await tx.insert(tripItems).values(
        srcItems.map((it) => ({
          tripId: cloneId,
          placeId: it.placeId,
          dayNumber: it.dayNumber,
          sortOrder: it.sortOrder,
          visitNote: it.visitNote,
          spentAmount: null,
        })),
      );
    }
    await tx
      .insert(tripProvinces)
      .values({ tripId: cloneId, provinceId: source.primaryProvinceId })
      .onConflictDoNothing();
  }
}

async function seedLikes(
  tx: Tx,
  authorIds: Map<string, string>,
  placeIds: Map<string, string>,
  tripIds: Map<string, string>,
) {
  for (const [key, slugs] of Object.entries(SEED_PLACE_LIKES)) {
    const userId = authorIds.get(key)!;
    const rows = slugs.map((s) => ({ userId, placeId: placeIds.get(s)! })).filter((r) => r.placeId);
    if (rows.length) await tx.insert(placeLikes).values(rows).onConflictDoNothing();
  }
  for (const [key, slugs] of Object.entries(SEED_TRIP_LIKES)) {
    const userId = authorIds.get(key)!;
    const rows = slugs.map((s) => ({ userId, tripId: tripIds.get(s)! })).filter((r) => r.tripId);
    if (rows.length) await tx.insert(tripLikes).values(rows).onConflictDoNothing();
  }
}

/** All engagement counters are derived from rows — never hard-coded. */
export async function deriveCounters(tx: Tx) {
  await tx.execute(sql`UPDATE places p SET likes_count = (SELECT count(*)::int FROM place_likes l WHERE l.place_id = p.id)`);
  await tx.execute(sql`UPDATE trips t SET likes_count = (SELECT count(*)::int FROM trip_likes l WHERE l.trip_id = t.id)`);
  await tx.execute(
    sql`UPDATE trips t SET clones_count = (SELECT count(*)::int FROM trips c WHERE c.cloned_from_trip_id = t.id)`,
  );
  await syncPlaceInclusionCounts(tx);
  await recomputePlacePopularity(tx);
  await recomputeTripTrending(tx);
}

export async function runSeed(url?: string) {
  const handle = createDb(url, { max: 1 });
  try {
    await handle.db.transaction(async (tx) => {
      const provinceIds = await seedGeography(tx);
      const authorIds = await seedAuthors(tx);
      const placeIds = await seedPlaces(tx, provinceIds, authorIds);
      const tripIds = await seedTrips(tx, provinceIds, authorIds, placeIds);
      await seedClones(tx, authorIds, tripIds);
      await seedLikes(tx, authorIds, placeIds, tripIds);
      await deriveCounters(tx);
    });
    const [counts] = await handle.db.execute<{ places: number; trips: number; provinces: number }>(sql`
      SELECT (SELECT count(*)::int FROM places WHERE status = 'approved') AS places,
             (SELECT count(*)::int FROM trips WHERE visibility = 'public') AS trips,
             (SELECT count(*)::int FROM provinces) AS provinces`);
    return counts;
  } finally {
    await handle.close();
  }
}

if (import.meta.main) {
  // Guard against seeding a province that does not exist in the canonical list.
  for (const p of SEED_PLACES) {
    if (!PROVINCE_BY_SLUG.has(p.provinceSlug)) throw new Error(`Unknown province slug ${p.provinceSlug}`);
  }
  runSeed()
    .then((c) => {
      console.log(`[seed] done: ${c?.provinces} provinces, ${c?.places} approved places, ${c?.trips} public trips`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error("[seed] failed:", err);
      process.exit(1);
    });
}

