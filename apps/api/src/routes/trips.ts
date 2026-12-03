import { Elysia } from "elysia";
import { z } from "zod";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  lte,
  mediaAssets,
  or,
  placeCardFields,
  places,
  provinces,
  recomputeTripTrending,
  regions,
  selectTripCards,
  sql,
  syncPlaceInclusionCounts,
  toPlaceCard,
  toTripCard,
  tripItems,
  tripLikes,
  tripProvinces,
  trips,
  type Database,
  type DbOrTx,
  type TripRow,
} from "@tourism/db";
import {
  CONTENT_CACHE_INVALIDATION,
  aiPlanRedisKey,
  fromAiPlanBodySchema,
  myTripsQuerySchema,
  slugify,
  tripCreateBodySchema,
  tripItemsBodySchema,
  tripPatchBodySchema,
  tripPublishBodySchema,
  tripsQuerySchema,
  uuidSchema,
  type AIPlanResultDTO,
  type TripDetailDTO,
  type TripItemInput,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError, isUniqueViolation, paginated } from "../lib/http";
import { attachMedia, cleanGallery } from "../lib/media";
import type { Viewer } from "../plugins/auth";
import { rbacPlugin } from "../plugins/rbac";
import { invalidate } from "../services/redis";

/**
 * One param name per path segment (`:ref`) so the Eden client can address it:
 * a slug on GET /trips/:ref, a trip UUID on every mutation.
 */
const idParams = z.object({ ref: uuidSchema });

/** Raised inside the AI-plan import transaction to roll it back with a 422. */
class PlanImportError extends Error {}

type OwnedTrip = { trip: TripRow } | { error: 403 | 404 };

async function loadOwnedTrip(db: DbOrTx, id: string, userId: string, lock = false): Promise<OwnedTrip> {
  const base = db.select().from(trips).where(eq(trips.id, id)).limit(1);
  const [trip] = lock ? await base.for("update") : await base;
  if (!trip) return { error: 404 };
  if (trip.userId !== userId) return { error: 403 };
  return { trip };
}

function ownershipError(code: 403 | 404) {
  return code === 404 ? apiError("trip_not_found", "ไม่พบทริปนี้") : apiError("forbidden", "แก้ไขได้เฉพาะเจ้าของทริปเท่านั้น");
}

/** Inserts with a random slug suffix; retries on the (astronomically rare) collision. */
async function insertTripWithSlug(db: DbOrTx, values: Omit<typeof trips.$inferInsert, "slug">): Promise<TripRow> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [row] = await db
        .insert(trips)
        .values({ ...values, slug: slugify(values.title) })
        .returning();
      if (row) return row;
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 2) throw error;
    }
  }
  throw new Error("could not allocate a trip slug");
}

/** Places a member may put in a trip: approved ones, plus their own pending proposals. */
async function usablePlaces(db: DbOrTx, placeIds: string[], userId: string) {
  if (placeIds.length === 0) return [];
  return db
    .select({ id: places.id, provinceId: places.provinceId })
    .from(places)
    .where(
      and(
        inArray(places.id, placeIds),
        or(eq(places.status, "approved"), and(eq(places.status, "pending"), eq(places.submittedByUserId, userId))),
      ),
    );
}

/** Replaces a trip's stops and keeps trip_provinces + place counters in sync. */
export async function replaceTripItems(tx: DbOrTx, trip: TripRow, items: TripItemInput[], userId: string) {
  const placeIds = [...new Set(items.map((i) => i.placeId))];
  const found = await usablePlaces(tx, placeIds, userId);
  if (found.length !== placeIds.length) {
    const known = new Set(found.map((p) => p.id));
    return { error: apiError("validation_error", "มีสถานที่ที่ไม่สามารถใช้ได้", placeIds.filter((id) => !known.has(id))) };
  }
  const tooLate = items.find((i) => i.dayNumber > trip.daysCount);
  if (tooLate) return { error: apiError("validation_error", `วันที่ ${tooLate.dayNumber} เกินจำนวนวันของทริป (${trip.daysCount} วัน)`) };

  const previous = await tx.select({ placeId: tripItems.placeId }).from(tripItems).where(eq(tripItems.tripId, trip.id));
  await tx.delete(tripItems).where(eq(tripItems.tripId, trip.id));
  if (items.length > 0) {
    // Normalise ordering per day: 0..n-1 in the order the client sent.
    const sorted = [...items].sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
    const counters = new Map<number, number>();
    await tx.insert(tripItems).values(
      sorted.map((i) => {
        const order = counters.get(i.dayNumber) ?? 0;
        counters.set(i.dayNumber, order + 1);
        return {
          tripId: trip.id,
          placeId: i.placeId,
          dayNumber: i.dayNumber,
          sortOrder: order,
          visitNote: i.visitNote ?? null,
          spentAmount: i.spentAmount ?? null,
        };
      }),
    );
  }
  const provinceIds = new Set([trip.primaryProvinceId, ...found.map((p) => p.provinceId)]);
  await tx
    .insert(tripProvinces)
    .values([...provinceIds].map((provinceId) => ({ tripId: trip.id, provinceId })))
    .onConflictDoNothing();
  await syncPlaceInclusionCounts(tx, [...new Set([...placeIds, ...previous.map((p) => p.placeId)])]);
  await tx.update(trips).set({ updatedAt: new Date() }).where(eq(trips.id, trip.id));
  return { error: null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `ref` is a slug (public pages) or the trip id (the owner's editor at /my-trips/[id]/edit). */
export async function loadTripDetail(db: Database, ref: string, viewer: Viewer | null): Promise<TripDetailDTO | null> {
  const [card] = await selectTripCards(db).where(UUID_RE.test(ref) ? eq(trips.id, ref) : eq(trips.slug, ref)).limit(1);
  if (!card) return null;
  const [trip] = await db.select().from(trips).where(eq(trips.id, card.id)).limit(1);
  if (!trip) return null;
  const isOwner = viewer !== null && viewer.userId === trip.userId;
  if (trip.visibility !== "public" && !isOwner) return null;

  const [itemRows, provinceRows, gallery, clonedFrom, liked] = await Promise.all([
    db
      .select({
        id: tripItems.id,
        placeId: tripItems.placeId,
        dayNumber: tripItems.dayNumber,
        sortOrder: tripItems.sortOrder,
        visitNote: tripItems.visitNote,
        spentAmount: tripItems.spentAmount,
        place: placeCardFields,
      })
      .from(tripItems)
      .innerJoin(places, eq(tripItems.placeId, places.id))
      .innerJoin(provinces, eq(places.provinceId, provinces.id))
      .innerJoin(regions, eq(provinces.regionId, regions.id))
      .where(eq(tripItems.tripId, trip.id))
      .orderBy(asc(tripItems.dayNumber), asc(tripItems.sortOrder)),
    db
      .select({ id: provinces.id, slug: provinces.slug, nameTh: provinces.nameTh })
      .from(tripProvinces)
      .innerJoin(provinces, eq(tripProvinces.provinceId, provinces.id))
      .where(eq(tripProvinces.tripId, trip.id))
      .orderBy(asc(provinces.nameTh)),
    cleanGallery(db, "trip", trip.id),
    trip.clonedFromTripId
      ? db
          .select({ id: trips.id, slug: trips.slug, title: trips.title, visibility: trips.visibility })
          .from(trips)
          .where(eq(trips.id, trip.clonedFromTripId))
          .limit(1)
      : Promise.resolve([]),
    viewer
      ? db
          .select({ userId: tripLikes.userId })
          .from(tripLikes)
          .where(and(eq(tripLikes.tripId, trip.id), eq(tripLikes.userId, viewer.userId)))
          .limit(1)
      : Promise.resolve([]),
  ]);
  const source = clonedFrom[0];

  return {
    ...toTripCard(card),
    accommodationCost: trip.accommodationCost,
    budgetBreakdown: trip.budgetBreakdown ?? null,
    summaryReview: trip.summaryReview,
    clonedFrom: source && source.visibility === "public" ? { id: source.id, slug: source.slug, title: source.title } : null,
    provinces: provinceRows,
    items: itemRows.map((r) => ({
      id: r.id,
      placeId: r.placeId,
      dayNumber: r.dayNumber,
      sortOrder: r.sortOrder,
      visitNote: r.visitNote,
      spentAmount: r.spentAmount,
      place: toPlaceCard(r.place),
    })),
    gallery,
    likedByMe: liked.length > 0,
    isOwner,
    createdAt: trip.createdAt.toISOString(),
  };
}

export function tripsRoutes(deps: AppDeps) {
  const { db, redis } = deps;
  const invalidateContent = () => invalidate(redis, CONTENT_CACHE_INVALIDATION);

  return new Elysia({ prefix: "/api/v1" })
    .use(rbacPlugin(deps))
    .get(
      "/trips",
      async ({ query }) => {
        const where = and(
          eq(trips.visibility, "public"),
          query.provinceSlug ? eq(provinces.slug, query.provinceSlug) : undefined,
          query.region ? eq(regions.code, query.region) : undefined,
          query.daysCount ? eq(trips.daysCount, query.daysCount) : undefined,
          query.maxBudget ? and(isNotNull(trips.totalBudget), lte(trips.totalBudget, query.maxBudget)) : undefined,
        );
        const order =
          query.sort === "newest"
            ? [desc(trips.publishedAt), asc(trips.id)]
            : query.sort === "budget_asc"
              ? [asc(trips.totalBudget), desc(trips.trendingScore)]
              : [desc(trips.trendingScore), desc(trips.publishedAt)];
        const [countRow] = await db
          .select({ total: sql<number>`count(*)::int` })
          .from(trips)
          .innerJoin(provinces, eq(trips.primaryProvinceId, provinces.id))
          .innerJoin(regions, eq(provinces.regionId, regions.id))
          .where(where);
        const rows = await selectTripCards(db)
          .where(where)
          .orderBy(...order)
          .limit(query.limit)
          .offset((query.page - 1) * query.limit);
        return paginated(rows.map(toTripCard), query.page, query.limit, Number(countRow?.total ?? 0));
      },
      { query: tripsQuerySchema },
    )
    .get(
      "/trips/:ref",
      async ({ params, viewer, status }) => {
        const detail = await loadTripDetail(db, params.ref, viewer);
        if (!detail) return status(404, apiError("trip_not_found", "ไม่พบทริปนี้"));
        if (detail.visibility === "public" && !detail.isOwner) {
          void db
            .update(trips)
            .set({ viewsCount: sql`${trips.viewsCount} + 1` })
            .where(eq(trips.id, detail.id))
            .catch((error: unknown) => console.error("[trips] views_count update failed", error));
        }
        return detail;
      },
      { params: z.object({ ref: z.string().min(1).max(200) }) },
    )
    .get(
      "/my-trips",
      async ({ query, user }) => {
        const rows = await selectTripCards(db)
          .where(and(eq(trips.userId, user.userId), query.visibility ? eq(trips.visibility, query.visibility) : undefined))
          .orderBy(desc(trips.updatedAt))
          .limit(200);
        return { items: rows.map(toTripCard) };
      },
      { member: true, query: myTripsQuerySchema },
    )
    .post(
      "/trips",
      async ({ body, user, status }) => {
        const [province] = await db.select({ id: provinces.id }).from(provinces).where(eq(provinces.id, body.primaryProvinceId)).limit(1);
        if (!province) return status(422, apiError("validation_error", "ไม่พบจังหวัดที่เลือก"));
        const trip = await db.transaction(async (tx) => {
          const row = await insertTripWithSlug(tx, {
            userId: user.userId,
            primaryProvinceId: body.primaryProvinceId,
            title: body.title,
            daysCount: body.daysCount,
            nightsCount: body.nightsCount,
            visibility: "private",
          });
          await tx.insert(tripProvinces).values({ tripId: row.id, provinceId: body.primaryProvinceId });
          return row;
        });
        return status(201, { id: trip.id, slug: trip.slug });
      },
      { member: true, body: tripCreateBodySchema },
    )
    .patch(
      "/trips/:ref",
      async ({ params, body, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const owned = await loadOwnedTrip(tx, params.ref, user.userId, true);
          if ("error" in owned) return { code: owned.error, body: ownershipError(owned.error) };
          const trip = owned.trip;
          const days = body.daysCount ?? trip.daysCount;
          const nights = body.nightsCount ?? trip.nightsCount;
          if (nights > days) return { code: 422 as const, body: apiError("validation_error", "จำนวนคืนต้องไม่มากกว่าจำนวนวัน") };
          if (body.daysCount !== undefined) {
            const [beyond] = await tx
              .select({ n: sql<number>`count(*)::int` })
              .from(tripItems)
              .where(and(eq(tripItems.tripId, trip.id), sql`${tripItems.dayNumber} > ${body.daysCount}`));
            if (Number(beyond?.n ?? 0) > 0) {
              return { code: 422 as const, body: apiError("validation_error", "ยังมีสถานที่ในวันที่เกินจำนวนวันใหม่ กรุณาย้ายออกก่อน") };
            }
          }

          let coverImageUrl: string | null | undefined;
          if (body.coverMediaId === null) coverImageUrl = null;
          else if (body.coverMediaId) {
            const [media] = await tx
              .select()
              .from(mediaAssets)
              .where(and(eq(mediaAssets.id, body.coverMediaId), eq(mediaAssets.uploaderUserId, user.userId)))
              .limit(1);
            if (!media || media.scanStatus !== "clean" || !media.publicUrl) {
              return { code: 422 as const, body: apiError("validation_error", "รูปปกต้องผ่านการสแกนความปลอดภัยก่อน") };
            }
            await attachMedia(tx, user.userId, [media.id], "trip", trip.id);
            coverImageUrl = media.publicUrl;
          }

          const primaryProvinceId = body.primaryProvinceId ?? trip.primaryProvinceId;
          if (body.provinceIds || body.primaryProvinceId) {
            const wanted = [...new Set([primaryProvinceId, ...(body.provinceIds ?? [])])];
            const valid = await tx.select({ id: provinces.id }).from(provinces).where(inArray(provinces.id, wanted));
            if (valid.length !== wanted.length) return { code: 422 as const, body: apiError("validation_error", "มีจังหวัดที่ไม่ถูกต้อง") };
            if (body.provinceIds) await tx.delete(tripProvinces).where(eq(tripProvinces.tripId, trip.id));
            await tx
              .insert(tripProvinces)
              .values(wanted.map((provinceId) => ({ tripId: trip.id, provinceId })))
              .onConflictDoNothing();
          }

          const [updated] = await tx
            .update(trips)
            .set({
              title: body.title,
              primaryProvinceId,
              daysCount: body.daysCount,
              nightsCount: body.nightsCount,
              accommodationName: body.accommodationName,
              accommodationCost: body.accommodationCost,
              totalBudget: body.totalBudget,
              budgetBreakdown: body.budgetBreakdown,
              summaryReview: body.summaryReview,
              coverImageUrl,
              updatedAt: new Date(),
            })
            .where(eq(trips.id, trip.id))
            .returning({ id: trips.id, slug: trips.slug, visibility: trips.visibility });
          return { code: 200 as const, body: updated };
        });
        if (result.code !== 200) return status(result.code, result.body);
        if (result.body?.visibility === "public") await invalidateContent();
        return result.body!;
      },
      { member: true, params: idParams, body: tripPatchBodySchema },
    )
    .put(
      "/trips/:ref/items",
      async ({ params, body, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const owned = await loadOwnedTrip(tx, params.ref, user.userId, true);
          if ("error" in owned) return { code: owned.error, body: ownershipError(owned.error), trip: null };
          const { error } = await replaceTripItems(tx, owned.trip, body.items, user.userId);
          if (error) return { code: 422 as const, body: error, trip: null };
          return { code: 200 as const, body: null, trip: owned.trip };
        });
        if (result.code !== 200) return status(result.code, result.body);
        await invalidateContent();
        return { ok: true as const, itemsCount: body.items.length };
      },
      { member: true, params: idParams, body: tripItemsBodySchema },
    )
    .post(
      "/trips/:ref/publish",
      async ({ params, body, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const owned = await loadOwnedTrip(tx, params.ref, user.userId, true);
          if ("error" in owned) return { code: owned.error, body: ownershipError(owned.error) };
          const trip = owned.trip;
          const [stops] = await tx.select({ n: sql<number>`count(*)::int` }).from(tripItems).where(eq(tripItems.tripId, trip.id));
          if (Number(stops?.n ?? 0) === 0) {
            return { code: 422 as const, body: apiError("validation_error", "เพิ่มสถานที่อย่างน้อย 1 แห่งก่อนเผยแพร่ทริป") };
          }
          const [beyond] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(tripItems)
            .where(and(eq(tripItems.tripId, trip.id), sql`${tripItems.dayNumber} > ${body.daysCount}`));
          if (Number(beyond?.n ?? 0) > 0) {
            return { code: 422 as const, body: apiError("validation_error", "มีสถานที่อยู่ในวันที่เกินจำนวนวันของทริป") };
          }
          const media = await attachMedia(tx, user.userId, body.mediaIds, "trip", trip.id);
          const firstClean = media.find((m) => m.scanStatus === "clean" && m.publicUrl);
          let cover = trip.coverImageUrl ?? firstClean?.publicUrl ?? null;
          if (!cover) {
            // Fall back to the first stop's photo so feed cards are never blank.
            const [firstPlace] = await tx
              .select({ url: places.coverImageUrl })
              .from(tripItems)
              .innerJoin(places, eq(tripItems.placeId, places.id))
              .where(and(eq(tripItems.tripId, trip.id), isNotNull(places.coverImageUrl)))
              .orderBy(asc(tripItems.dayNumber), asc(tripItems.sortOrder))
              .limit(1);
            cover = firstPlace?.url ?? null;
          }
          const now = new Date();
          const [updated] = await tx
            .update(trips)
            .set({
              title: body.title,
              daysCount: body.daysCount,
              nightsCount: body.nightsCount,
              accommodationName: body.accommodationName ?? null,
              accommodationCost: body.accommodationCost ?? null,
              totalBudget: body.totalBudget,
              budgetBreakdown: body.budgetBreakdown,
              summaryReview: body.summaryReview,
              coverImageUrl: cover,
              visibility: "public",
              publishedAt: trip.publishedAt ?? now,
              updatedAt: now,
            })
            .where(eq(trips.id, trip.id))
            .returning({ id: trips.id, slug: trips.slug });
          await recomputeTripTrending(tx, trip.id);
          return { code: 200 as const, body: updated };
        });
        if (result.code !== 200) return status(result.code, result.body);
        await invalidateContent();
        return result.body!;
      },
      { member: true, params: idParams, body: tripPublishBodySchema },
    )
    .post(
      "/trips/:ref/unpublish",
      async ({ params, user, status }) => {
        const owned = await loadOwnedTrip(db, params.ref, user.userId);
        if ("error" in owned) return status(owned.error, ownershipError(owned.error));
        await db.update(trips).set({ visibility: "private", trendingScore: 0, updatedAt: new Date() }).where(eq(trips.id, params.ref));
        await invalidateContent();
        return { ok: true as const };
      },
      { member: true, params: idParams },
    )
    .delete(
      "/trips/:ref",
      async ({ params, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const owned = await loadOwnedTrip(tx, params.ref, user.userId, true);
          if ("error" in owned) return { code: owned.error, placeIds: [] as string[], wasPublic: false };
          const items = await tx.select({ placeId: tripItems.placeId }).from(tripItems).where(eq(tripItems.tripId, params.ref));
          await tx.delete(trips).where(eq(trips.id, params.ref));
          await syncPlaceInclusionCounts(tx, [...new Set(items.map((i) => i.placeId))]);
          return { code: 200 as const, placeIds: items.map((i) => i.placeId), wasPublic: owned.trip.visibility === "public" };
        });
        if (result.code !== 200) return status(result.code, ownershipError(result.code));
        if (result.wasPublic) await invalidateContent();
        return { ok: true as const };
      },
      { member: true, params: idParams },
    )
    .post(
      "/trips/:ref/clone",
      async ({ params, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [source] = await tx.select().from(trips).where(eq(trips.id, params.ref)).for("update").limit(1);
          if (!source || source.visibility !== "public") return null;
          const copy = await insertTripWithSlug(tx, {
            userId: user.userId,
            primaryProvinceId: source.primaryProvinceId,
            title: `${source.title} (สำเนาของฉัน)`.slice(0, 160),
            daysCount: source.daysCount,
            nightsCount: source.nightsCount,
            accommodationName: source.accommodationName,
            accommodationCost: source.accommodationCost,
            totalBudget: source.totalBudget,
            budgetBreakdown: source.budgetBreakdown,
            coverImageUrl: source.coverImageUrl,
            clonedFromTripId: source.id,
            visibility: "private",
          });
          const items = await tx.select().from(tripItems).where(eq(tripItems.tripId, source.id));
          if (items.length > 0) {
            await tx.insert(tripItems).values(
              items.map((i) => ({
                tripId: copy.id,
                placeId: i.placeId,
                dayNumber: i.dayNumber,
                sortOrder: i.sortOrder,
                visitNote: i.visitNote,
                spentAmount: i.spentAmount,
              })),
            );
          }
          const provinceRows = await tx.select({ provinceId: tripProvinces.provinceId }).from(tripProvinces).where(eq(tripProvinces.tripId, source.id));
          const provinceIds = new Set([source.primaryProvinceId, ...provinceRows.map((p) => p.provinceId)]);
          await tx
            .insert(tripProvinces)
            .values([...provinceIds].map((provinceId) => ({ tripId: copy.id, provinceId })))
            .onConflictDoNothing();
          const [counted] = await tx
            .update(trips)
            .set({ clonesCount: sql`(SELECT count(*)::int FROM ${trips} t WHERE t.cloned_from_trip_id = ${source.id})` })
            .where(eq(trips.id, source.id))
            .returning({ clonesCount: trips.clonesCount });
          await recomputeTripTrending(tx, source.id);
          await syncPlaceInclusionCounts(tx, [...new Set(items.map((i) => i.placeId))]);
          return { id: copy.id, slug: copy.slug, sourceClonesCount: counted?.clonesCount ?? 0 };
        });
        if (!result) return status(404, apiError("trip_not_found", "ทริปนี้ไม่เปิดสาธารณะหรือถูกลบไปแล้ว"));
        await invalidateContent();
        return status(201, result);
      },
      { member: true, params: idParams },
    )
    .post(
      "/trips/:ref/like",
      async ({ params, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [trip] = await tx
            .select({ id: trips.id, visibility: trips.visibility })
            .from(trips)
            .where(eq(trips.id, params.ref))
            .for("update")
            .limit(1);
          if (!trip || trip.visibility !== "public") return null;
          const removed = await tx
            .delete(tripLikes)
            .where(and(eq(tripLikes.tripId, params.ref), eq(tripLikes.userId, user.userId)))
            .returning({ userId: tripLikes.userId });
          const liked = removed.length === 0;
          if (liked) await tx.insert(tripLikes).values({ tripId: params.ref, userId: user.userId }).onConflictDoNothing();
          const [updated] = await tx
            .update(trips)
            .set({ likesCount: sql`(SELECT count(*)::int FROM ${tripLikes} WHERE ${tripLikes.tripId} = ${params.ref})` })
            .where(eq(trips.id, params.ref))
            .returning({ likesCount: trips.likesCount });
          await recomputeTripTrending(tx, params.ref);
          return { liked, likesCount: updated?.likesCount ?? 0 };
        });
        if (!result) return status(404, apiError("trip_not_found", "ไม่พบทริปนี้"));
        return result;
      },
      { member: true, params: idParams },
    )
    .post(
      "/trips/from-ai-plan",
      async ({ body, user, status }) => {
        const raw = await redis.get(aiPlanRedisKey(body.jobId));
        if (!raw) return status(404, apiError("plan_not_found", "แผนการเดินทางหมดอายุแล้ว กรุณาสร้างใหม่อีกครั้ง"));
        const plan = JSON.parse(raw) as AIPlanResultDTO;
        const items: TripItemInput[] = plan.days.flatMap((day) =>
          day.stops.map((stop) => ({
            placeId: stop.placeId,
            dayNumber: day.dayNumber,
            sortOrder: stop.sortOrder,
            visitNote: stop.noteTh || null,
            spentAmount: null,
          })),
        );
        const b = plan.budget;
        const result = await db.transaction(async (tx) => {
          const trip = await insertTripWithSlug(tx, {
            userId: user.userId,
            primaryProvinceId: plan.province.id,
            title: (body.title ?? plan.titleTh).slice(0, 160),
            daysCount: plan.days.length,
            nightsCount: Math.min(plan.request.nightsCount, plan.days.length),
            accommodationName: plan.accommodation?.nameTh ?? null,
            accommodationCost: plan.accommodation ? b.stay : null,
            totalBudget: b.stay + b.food + b.transport + b.activities + b.other,
            budgetBreakdown: { stay: b.stay, food: b.food, transport: b.transport, activities: b.activities, other: b.other },
            visibility: "private",
          });
          await tx.insert(tripProvinces).values({ tripId: trip.id, provinceId: plan.province.id }).onConflictDoNothing();
          const { error } = await replaceTripItems(tx, trip, items, user.userId);
          if (error) throw new PlanImportError(error.message);
          return { id: trip.id, slug: trip.slug };
        }).catch((error: unknown) => {
          if (error instanceof PlanImportError) return error;
          throw error;
        });
        if (result instanceof PlanImportError) return status(422, apiError("validation_error", result.message));
        return status(201, result);
      },
      { member: true, body: fromAiPlanBodySchema },
    );
}
