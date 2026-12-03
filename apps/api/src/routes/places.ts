import { Elysia } from "elysia";
import { z } from "zod";
import {
  and,
  asc,
  desc,
  distanceKmSql,
  eq,
  exists,
  ne,
  placeLikes,
  places,
  provinces,
  selectPlaceCards,
  selectPlaceCardsWithDistance,
  sql,
  toPlaceCard,
  topTrendingTrips,
  tripItems,
  trips,
  withinRadiusSql,
  PLACE_POPULARITY_SQL,
  type Database,
} from "@tourism/db";
import { PROVINCE_SHAPES } from "@tourism/shared/map";
import {
  PROVINCE_BY_SLUG,
  REDIS_KEYS,
  placeProposeBodySchema,
  placesQuerySchema,
  slugify,
  uuidSchema,
  type PlaceCardDTO,
  type PlaceDetailDTO,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError, isUniqueViolation, paginated } from "../lib/http";
import { attachMedia, cleanGallery } from "../lib/media";
import { findProvinceBySlug, placeScope } from "../lib/scope";
import { PROPOSE_RATE_LIMIT, hitRateLimit } from "../plugins/rate-limit";
import { rbacPlugin } from "../plugins/rbac";
import { invalidate } from "../services/redis";
import type { Viewer } from "../plugins/auth";

/** ~10 km of slack around the simplified province polygon for islands and coastlines. */
const PROVINCE_BOUNDS_MARGIN_DEG = 0.1;

export function isInsideProvinceBounds(isoCode: string, lat: number, lng: number): boolean {
  const shape = PROVINCE_SHAPES[isoCode];
  if (!shape) return false;
  const [w, s, e, n] = shape.geoBounds;
  const m = PROVINCE_BOUNDS_MARGIN_DEG;
  return lng >= w - m && lng <= e + m && lat >= s - m && lat <= n + m;
}

const NEARBY_RADIUS_KM = 25;
const DEFAULT_NEAR_ME_RADIUS_KM = 25;

export async function loadPlaceDetail(db: Database, slug: string, viewer: Viewer | null): Promise<PlaceDetailDTO | null> {
  const [row] = await db
    .select({ card: places })
    .from(places)
    .where(eq(places.slug, slug))
    .limit(1);
  if (!row) return null;
  const place = row.card;
  if (place.status !== "approved") {
    const allowed = viewer && !viewer.banned && (viewer.role === "admin" || viewer.userId === place.submittedByUserId);
    if (!allowed) return null;
  }

  const [cardRow] = await selectPlaceCards(db).where(eq(places.id, place.id)).limit(1);
  if (!cardRow) return null;

  const distance = distanceKmSql(place.latitude, place.longitude);
  const [gallery, nearbyRows, relatedTrips, liked] = await Promise.all([
    cleanGallery(db, "place", place.id),
    selectPlaceCardsWithDistance(db, distance)
      .where(and(placeScope({}), ne(places.id, place.id), withinRadiusSql(place.latitude, place.longitude, NEARBY_RADIUS_KM)))
      .orderBy(asc(distance))
      .limit(6),
    topTrendingTrips(
      db,
      6,
      exists(sql`SELECT 1 FROM ${tripItems} WHERE ${tripItems.tripId} = ${trips.id} AND ${tripItems.placeId} = ${place.id}`),
    ),
    viewer
      ? db
          .select({ userId: placeLikes.userId })
          .from(placeLikes)
          .where(and(eq(placeLikes.placeId, place.id), eq(placeLikes.userId, viewer.userId)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    ...toPlaceCard(cardRow),
    descriptionTh: place.descriptionTh,
    openingHours: place.openingHours,
    viewsCount: place.viewsCount,
    status: place.status,
    gallery,
    likedByMe: liked.length > 0,
    relatedTrips,
    nearby: nearbyRows.map((r) => toPlaceCard(r, r.distanceKm)),
    createdAt: place.createdAt.toISOString(),
  };
}

export function placesRoutes(deps: AppDeps) {
  const { db, redis } = deps;

  return new Elysia({ prefix: "/api/v1/places" })
    .use(rbacPlugin(deps))
    .get(
      "",
      async ({ query }) => {
        let provinceId: number | undefined;
        if (query.provinceSlug) {
          const province = PROVINCE_BY_SLUG.get(query.provinceSlug);
          const found = province ? await findProvinceBySlug(db, province.slug) : null;
          if (!found) return paginated<PlaceCardDTO>([], query.page, query.limit, 0);
          provinceId = found.id;
        }
        const offset = (query.page - 1) * query.limit;
        const near = query.lat !== undefined && query.lng !== undefined ? { lat: query.lat, lng: query.lng } : null;
        const where = and(
          placeScope({ category: query.category, provinceId, regionCode: query.region }),
          near ? withinRadiusSql(near.lat, near.lng, query.radiusKm ?? DEFAULT_NEAR_ME_RADIUS_KM) : undefined,
        );
        const [countRow] = await db.select({ total: sql<number>`count(*)::int` }).from(places).where(where);
        const total = Number(countRow?.total ?? 0);

        if (near) {
          const distance = distanceKmSql(near.lat, near.lng);
          const sort = query.sort ?? "distance";
          const order =
            sort === "popular"
              ? [desc(places.popularityScore), asc(distance)]
              : sort === "newest"
                ? [desc(places.createdAt), asc(distance)]
                : [asc(distance), asc(places.id)];
          const rows = await selectPlaceCardsWithDistance(db, distance)
            .where(where)
            .orderBy(...order)
            .limit(query.limit)
            .offset(offset);
          return paginated(rows.map((r) => toPlaceCard(r, r.distanceKm)), query.page, query.limit, total);
        }

        const order =
          query.sort === "newest"
            ? [desc(places.createdAt), asc(places.id)]
            : [desc(places.popularityScore), desc(places.likesCount), asc(places.nameTh), asc(places.id)];
        const rows = await selectPlaceCards(db)
          .where(where)
          .orderBy(...order)
          .limit(query.limit)
          .offset(offset);
        return paginated(rows.map((r) => toPlaceCard(r)), query.page, query.limit, total);
      },
      { query: placesQuerySchema },
    )
    .get(
      "/:ref",
      async ({ params, viewer, status }) => {
        const detail = await loadPlaceDetail(db, params.ref, viewer);
        if (!detail) return status(404, apiError("place_not_found", "ไม่พบสถานที่นี้"));
        if (detail.status === "approved") {
          // Fire-and-forget: a failed counter update must not fail the page.
          void db
            .update(places)
            .set({ viewsCount: sql`${places.viewsCount} + 1` })
            .where(eq(places.id, detail.id))
            .catch((error: unknown) => console.error("[places] views_count update failed", error));
        }
        return detail;
      },
      { params: z.object({ ref: z.string().min(1).max(200) }) },
    )
    .post(
      "/propose",
      async ({ body, user, ip, status }) => {
        const limit = await hitRateLimit(redis, PROPOSE_RATE_LIMIT, ip);
        if (!limit.allowed) return status(429, apiError("rate_limited", "ส่งข้อเสนอถี่เกินไป กรุณาลองใหม่ภายหลัง"));

        const [province] = await db
          .select({ isoCode: provinces.isoCode, nameTh: provinces.nameTh })
          .from(provinces)
          .where(eq(provinces.id, body.provinceId))
          .limit(1);
        if (!province) return status(422, apiError("validation_error", "ไม่พบจังหวัดที่เลือก"));
        if (!isInsideProvinceBounds(province.isoCode, body.latitude, body.longitude)) {
          return status(422, apiError("validation_error", `พิกัดไม่อยู่ในจังหวัด${province.nameTh}`, [{ path: ["latitude"], message: "outside province" }]));
        }

        try {
          const created = await db.transaction(async (tx) => {
            const [place] = await tx
              .insert(places)
              .values({
                provinceId: body.provinceId,
                districtName: body.districtName,
                nameTh: body.nameTh,
                nameEn: body.nameEn ?? null,
                slug: slugify(body.nameEn ?? "", undefined, "place"),
                category: body.category,
                descriptionTh: body.descriptionTh,
                tags: body.tags,
                latitude: body.latitude,
                longitude: body.longitude,
                estimatedCostMin: body.estimatedCostMin,
                estimatedCostMax: body.estimatedCostMax,
                openingHours: body.openingHours ?? null,
                status: "pending",
                submittedByUserId: user.userId,
              })
              .returning({ id: places.id, slug: places.slug, status: places.status });
            if (!place) throw new Error("place insert returned no row");
            if (body.mediaId) {
              const [media] = await attachMedia(tx, user.userId, [body.mediaId], "place", place.id);
              if (media?.scanStatus === "clean" && media.publicUrl) {
                await tx.update(places).set({ coverImageUrl: media.publicUrl }).where(eq(places.id, place.id));
              }
            }
            return place;
          });
          return status(201, created);
        } catch (error) {
          if (isUniqueViolation(error)) return status(409, apiError("conflict", "มีสถานที่ชื่อนี้แล้ว กรุณาลองอีกครั้ง"));
          throw error;
        }
      },
      { member: true, body: placeProposeBodySchema },
    )
    .post(
      "/:ref/like",
      async ({ params, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [place] = await tx
            .select({ id: places.id, status: places.status })
            .from(places)
            .where(eq(places.id, params.ref))
            .for("update")
            .limit(1);
          if (!place || place.status !== "approved") return null;
          const removed = await tx
            .delete(placeLikes)
            .where(and(eq(placeLikes.placeId, params.ref), eq(placeLikes.userId, user.userId)))
            .returning({ userId: placeLikes.userId });
          const liked = removed.length === 0;
          if (liked) await tx.insert(placeLikes).values({ placeId: params.ref, userId: user.userId }).onConflictDoNothing();
          const [updated] = await tx
            .update(places)
            .set({
              likesCount: sql`(SELECT count(*)::int FROM ${placeLikes} WHERE ${placeLikes.placeId} = ${params.ref})`,
              updatedAt: new Date(),
            })
            .where(eq(places.id, params.ref))
            .returning({ likesCount: places.likesCount });
          const [scored] = await tx
            .update(places)
            .set({ popularityScore: PLACE_POPULARITY_SQL })
            .where(eq(places.id, params.ref))
            .returning({ popularityScore: places.popularityScore });
          return { liked, likesCount: updated?.likesCount ?? 0, popularityScore: scored?.popularityScore ?? 0 };
        });
        if (!result) return status(404, apiError("place_not_found", "ไม่พบสถานที่นี้"));
        await invalidate(redis, { keys: [REDIS_KEYS.homeHighlights] });
        return result;
      },
      { member: true, params: z.object({ ref: uuidSchema }) },
    );
}
