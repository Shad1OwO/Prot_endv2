import { Elysia } from "elysia";
import { z } from "zod";
import {
  adminAuditLog,
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  mediaAssets,
  or,
  places,
  provinces,
  regions,
  sql,
  syncPlaceInclusionCounts,
  toPlaceCard,
  placeCardFields,
  selectTripCards,
  toTripCard,
  tripItems,
  trips,
  users,
  type DbOrTx,
  type SQL,
} from "@tourism/db";
import {
  CONTENT_CACHE_INVALIDATION,
  PLACE_CATEGORIES,
  adminDeleteTripBodySchema,
  adminPlaceCreateBodySchema,
  adminPlacePatchBodySchema,
  adminPlacesQuerySchema,
  adminTripsQuerySchema,
  adminUnpublishTripBodySchema,
  adminUsersQuerySchema,
  banBodySchema,
  roleBodySchema,
  slugify,
  uuidSchema,
  type AdminPlaceRowDTO,
  type AdminStatsDTO,
  type AdminTripRowDTO,
  type AdminUserRowDTO,
  type PlaceCategory,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError, iso, isUniqueViolation, paginated } from "../lib/http";
import { attachMedia, toMediaDTO } from "../lib/media";
import { rbacPlugin } from "../plugins/rbac";
import { mediaObjectKeys } from "../services/r2";
import { invalidate } from "../services/redis";
import { likePattern } from "./search";
import { isInsideProvinceBounds } from "./places";

const idParams = z.object({ id: uuidSchema });

async function audit(db: DbOrTx, adminUserId: string, action: string, targetType: string, targetId: string, reason?: string | null) {
  await db.insert(adminAuditLog).values({ adminUserId, action, targetType, targetId, reason: reason ?? null });
}

const adminPlaceFields = {
  ...placeCardFields,
  status: places.status,
  descriptionTh: places.descriptionTh,
  openingHours: places.openingHours,
  viewsCount: places.viewsCount,
  createdAt: places.createdAt,
  updatedAt: places.updatedAt,
  submitterId: users.id,
  submitterName: users.name,
  submitterEmail: users.email,
};

async function adminPlaceRows(db: DbOrTx, where: SQL | undefined, limit: number, offset: number): Promise<AdminPlaceRowDTO[]> {
  const rows = await db
    .select(adminPlaceFields)
    .from(places)
    .innerJoin(provinces, eq(places.provinceId, provinces.id))
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .leftJoin(users, eq(places.submittedByUserId, users.id))
    .where(where)
    .orderBy(sql`CASE WHEN ${places.status} = 'pending' THEN 0 ELSE 1 END`, desc(places.createdAt))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({
    ...toPlaceCard(r),
    status: r.status,
    descriptionTh: r.descriptionTh,
    openingHours: r.openingHours,
    viewsCount: r.viewsCount,
    submittedBy: r.submitterId ? { id: r.submitterId, name: r.submitterName ?? "", email: r.submitterEmail ?? "" } : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/** Binds an admin's own upload to the place; returns its URL when it already passed the scan. */
async function coverFromMedia(db: DbOrTx, adminUserId: string, mediaId: string | undefined, placeId: string): Promise<string | null> {
  if (!mediaId) return null;
  const [media] = await attachMedia(db, adminUserId, [mediaId], "place", placeId);
  return media?.scanStatus === "clean" && media.publicUrl ? media.publicUrl : null;
}

/** Deletes media rows for an entity and returns the R2 keys to remove after commit. */
async function detachEntityMedia(db: DbOrTx, entityType: "place" | "trip", entityIds: string[]): Promise<string[]> {
  if (entityIds.length === 0) return [];
  const removed = await db
    .delete(mediaAssets)
    .where(and(eq(mediaAssets.entityType, entityType), inArray(mediaAssets.entityId, entityIds)))
    .returning({ quarantineKey: mediaAssets.quarantineKey, publicKey: mediaAssets.publicKey });
  return removed.flatMap(mediaObjectKeys);
}

export function adminRoutes(deps: AppDeps) {
  const { db, redis, sessions, storage, queues } = deps;
  const invalidateContent = () => invalidate(redis, CONTENT_CACHE_INVALIDATION);
  const deleteObjects = async (keys: string[]) => {
    try {
      await storage.deleteObjects(keys);
    } catch (error) {
      // The DB rows are gone; orphaned objects are harmless and logged for cleanup.
      console.error("[admin] R2 deletion failed", keys, error);
    }
  };

  return new Elysia({ prefix: "/api/v1/admin" })
    .use(rbacPlugin(deps))
    .get(
      "/stats",
      async () => {
        const [byCategory, placeStatus, tripVisibility, userStats, mediaStats, queueCounts, recentPending] = await Promise.all([
          db
            .select({ category: places.category, n: sql<number>`count(*)::int` })
            .from(places)
            .where(eq(places.status, "approved"))
            .groupBy(places.category),
          db.select({ status: places.status, n: sql<number>`count(*)::int` }).from(places).groupBy(places.status),
          db.select({ visibility: trips.visibility, n: sql<number>`count(*)::int` }).from(trips).groupBy(trips.visibility),
          db
            .select({
              total: sql<number>`count(*)::int`,
              admins: sql<number>`count(*) FILTER (WHERE ${users.role} = 'admin')::int`,
              banned: sql<number>`count(*) FILTER (WHERE ${users.isBanned})::int`,
            })
            .from(users),
          db.select({ status: mediaAssets.scanStatus, n: sql<number>`count(*)::int` }).from(mediaAssets).groupBy(mediaAssets.scanStatus),
          queues.mediaScanCounts().catch(() => ({ waiting: 0, active: 0, failed: 0 })),
          adminPlaceRows(db, eq(places.status, "pending"), 5, 0),
        ]);
        const placesByCategory = Object.fromEntries(PLACE_CATEGORIES.map((c) => [c, 0])) as Record<PlaceCategory, number>;
        for (const row of byCategory) placesByCategory[row.category] = Number(row.n);
        const statusCount = (s: string) => Number(placeStatus.find((r) => r.status === s)?.n ?? 0);
        const tripCount = (v: string) => Number(tripVisibility.find((r) => r.visibility === v)?.n ?? 0);
        const mediaCount = (s: string) => Number(mediaStats.find((r) => r.status === s)?.n ?? 0);
        const u = userStats[0];
        return {
          placesByCategory,
          totalApprovedPlaces: statusCount("approved"),
          pendingPlaces: statusCount("pending"),
          rejectedPlaces: statusCount("rejected"),
          publicTrips: tripCount("public"),
          privateTrips: tripCount("private"),
          totalUsers: Number(u?.total ?? 0),
          adminUsers: Number(u?.admins ?? 0),
          bannedUsers: Number(u?.banned ?? 0),
          media: {
            scanning: mediaCount("scanning"),
            clean: mediaCount("clean"),
            rejected: mediaCount("rejected"),
            queueWaiting: queueCounts.waiting,
            queueActive: queueCounts.active,
            queueFailed: queueCounts.failed,
          },
          recentPending,
        } satisfies AdminStatsDTO;
      },
      { admin: true },
    )
    // ---------------------------------------------------------------- places
    .get(
      "/places",
      async ({ query }) => {
        const where = and(
          query.status ? eq(places.status, query.status) : undefined,
          query.category ? eq(places.category, query.category) : undefined,
          query.provinceSlug ? eq(provinces.slug, query.provinceSlug) : undefined,
          query.q
            ? or(ilike(places.nameTh, likePattern(query.q)), ilike(sql`coalesce(${places.nameEn}, '')`, likePattern(query.q)), ilike(places.slug, likePattern(query.q)))
            : undefined,
        );
        const [countRow] = await db
          .select({ total: sql<number>`count(*)::int` })
          .from(places)
          .innerJoin(provinces, eq(places.provinceId, provinces.id))
          .where(where);
        const items = await adminPlaceRows(db, where, query.limit, (query.page - 1) * query.limit);
        return paginated(items, query.page, query.limit, Number(countRow?.total ?? 0));
      },
      { admin: true, query: adminPlacesQuerySchema },
    )
    .post(
      "/places",
      async ({ body, user, status }) => {
        const [province] = await db
          .select({ isoCode: provinces.isoCode, nameTh: provinces.nameTh })
          .from(provinces)
          .where(eq(provinces.id, body.provinceId))
          .limit(1);
        if (!province) return status(422, apiError("validation_error", "ไม่พบจังหวัดที่เลือก"));
        if (!isInsideProvinceBounds(province.isoCode, body.latitude, body.longitude)) {
          return status(422, apiError("validation_error", `พิกัดไม่อยู่ในจังหวัด${province.nameTh}`));
        }
        try {
          const [created] = await db
            .insert(places)
            .values({
              provinceId: body.provinceId,
              districtName: body.districtName,
              nameTh: body.nameTh,
              nameEn: body.nameEn ?? null,
              slug: body.slug ?? slugify(body.nameEn ?? "", undefined, "place"),
              category: body.category,
              descriptionTh: body.descriptionTh,
              tags: body.tags,
              latitude: body.latitude,
              longitude: body.longitude,
              estimatedCostMin: body.estimatedCostMin,
              estimatedCostMax: body.estimatedCostMax,
              openingHours: body.openingHours ?? null,
              coverImageUrl: body.coverImageUrl ?? null,
              status: "approved",
              submittedByUserId: user.userId,
            })
            .returning({ id: places.id, slug: places.slug });
          if (!created) throw new Error("place insert returned no row");
          const mediaCover = await coverFromMedia(db, user.userId, body.mediaId, created.id);
          if (mediaCover) await db.update(places).set({ coverImageUrl: mediaCover }).where(eq(places.id, created.id));
          await audit(db, user.userId, "place.create", "place", created.id);
          await invalidateContent();
          return status(201, created);
        } catch (error) {
          if (isUniqueViolation(error)) return status(409, apiError("conflict", "slug นี้ถูกใช้แล้ว"));
          throw error;
        }
      },
      { admin: true, body: adminPlaceCreateBodySchema },
    )
    .patch(
      "/places/:id",
      async ({ params, body, user, status }) => {
        const [current] = await db.select().from(places).where(eq(places.id, params.id)).limit(1);
        if (!current) return status(404, apiError("place_not_found", "ไม่พบสถานที่นี้"));
        const provinceId = body.provinceId ?? current.provinceId;
        const lat = body.latitude ?? current.latitude;
        const lng = body.longitude ?? current.longitude;
        if (body.provinceId !== undefined || body.latitude !== undefined || body.longitude !== undefined) {
          const [province] = await db.select({ isoCode: provinces.isoCode, nameTh: provinces.nameTh }).from(provinces).where(eq(provinces.id, provinceId)).limit(1);
          if (!province) return status(422, apiError("validation_error", "ไม่พบจังหวัดที่เลือก"));
          if (!isInsideProvinceBounds(province.isoCode, lat, lng)) {
            return status(422, apiError("validation_error", `พิกัดไม่อยู่ในจังหวัด${province.nameTh}`));
          }
        }
        const min = body.estimatedCostMin ?? current.estimatedCostMin;
        const max = body.estimatedCostMax ?? current.estimatedCostMax;
        if (max < min) return status(422, apiError("validation_error", "ค่าใช้จ่ายสูงสุดต้องไม่น้อยกว่าค่าใช้จ่ายต่ำสุด"));
        const mediaCover = await coverFromMedia(db, user.userId, body.mediaId, params.id);
        try {
          const [updated] = await db
            .update(places)
            .set({
              provinceId: body.provinceId,
              districtName: body.districtName,
              nameTh: body.nameTh,
              nameEn: body.nameEn,
              slug: body.slug,
              category: body.category,
              descriptionTh: body.descriptionTh,
              tags: body.tags,
              latitude: body.latitude,
              longitude: body.longitude,
              estimatedCostMin: body.estimatedCostMin,
              estimatedCostMax: body.estimatedCostMax,
              openingHours: body.openingHours,
              coverImageUrl: mediaCover ?? body.coverImageUrl,
              status: body.status,
              updatedAt: new Date(),
            })
            .where(eq(places.id, params.id))
            .returning({ id: places.id, slug: places.slug, status: places.status });
          const action = body.status && body.status !== current.status ? `place.${body.status}` : "place.update";
          await audit(db, user.userId, action, "place", params.id, body.moderationNote ?? null);
          await invalidateContent();
          return updated!;
        } catch (error) {
          if (isUniqueViolation(error)) return status(409, apiError("conflict", "slug นี้ถูกใช้แล้ว"));
          throw error;
        }
      },
      { admin: true, params: idParams, body: adminPlacePatchBodySchema },
    )
    .delete(
      "/places/:id",
      async ({ params, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [place] = await tx.select({ id: places.id }).from(places).where(eq(places.id, params.id)).for("update").limit(1);
          if (!place) return null;
          // Remove the place from members' trips first (trip_items -> places is ON DELETE RESTRICT).
          const affected = await tx.delete(tripItems).where(eq(tripItems.placeId, params.id)).returning({ tripId: tripItems.tripId });
          const tripIds = [...new Set(affected.map((a) => a.tripId))];
          if (tripIds.length > 0) await tx.update(trips).set({ updatedAt: new Date() }).where(inArray(trips.id, tripIds));
          const keys = await detachEntityMedia(tx, "place", [params.id]);
          await tx.delete(places).where(eq(places.id, params.id));
          await audit(tx, user.userId, "place.delete", "place", params.id);
          return { keys, affectedTrips: tripIds.length };
        });
        if (!result) return status(404, apiError("place_not_found", "ไม่พบสถานที่นี้"));
        await deleteObjects(result.keys);
        await invalidateContent();
        return { ok: true as const, removedFromTrips: result.affectedTrips, deletedObjects: result.keys.length };
      },
      { admin: true, params: idParams },
    )
    // ---------------------------------------------------------------- trips
    .get(
      "/trips",
      async ({ query }) => {
        const where = and(
          query.visibility ? eq(trips.visibility, query.visibility) : undefined,
          query.provinceSlug ? eq(provinces.slug, query.provinceSlug) : undefined,
          query.q ? or(ilike(trips.title, likePattern(query.q)), ilike(users.email, likePattern(query.q))) : undefined,
        );
        const [countRow] = await db
          .select({ total: sql<number>`count(*)::int` })
          .from(trips)
          .innerJoin(provinces, eq(trips.primaryProvinceId, provinces.id))
          .innerJoin(users, eq(trips.userId, users.id))
          .where(where);
        const rows = await selectTripCards(db)
          .where(where)
          .orderBy(desc(trips.updatedAt))
          .limit(query.limit)
          .offset((query.page - 1) * query.limit);
        const ids = rows.map((r) => r.id);
        const [media, emails] = await Promise.all([
          ids.length
            ? db.select().from(mediaAssets).where(and(eq(mediaAssets.entityType, "trip"), inArray(mediaAssets.entityId, ids))).orderBy(asc(mediaAssets.createdAt))
            : Promise.resolve([]),
          ids.length
            ? db.select({ tripId: trips.id, email: users.email }).from(trips).innerJoin(users, eq(trips.userId, users.id)).where(inArray(trips.id, ids))
            : Promise.resolve([]),
        ]);
        const items: AdminTripRowDTO[] = rows.map((r) => ({
          ...toTripCard(r),
          media: media.filter((m) => m.entityId === r.id).map(toMediaDTO),
          authorEmail: emails.find((e) => e.tripId === r.id)?.email ?? "",
        }));
        return paginated(items, query.page, query.limit, Number(countRow?.total ?? 0));
      },
      { admin: true, query: adminTripsQuerySchema },
    )
    .post(
      "/trips/:id/unpublish",
      async ({ params, body, user, status }) => {
        const [updated] = await db
          .update(trips)
          .set({ visibility: "private", trendingScore: 0, updatedAt: new Date() })
          .where(eq(trips.id, params.id))
          .returning({ id: trips.id });
        if (!updated) return status(404, apiError("trip_not_found", "ไม่พบทริปนี้"));
        await audit(db, user.userId, "trip.unpublish", "trip", params.id, body.reason);
        await invalidateContent();
        return { ok: true as const };
      },
      { admin: true, params: idParams, body: adminUnpublishTripBodySchema },
    )
    .delete(
      "/trips/:id",
      async ({ params, body, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [trip] = await tx.select({ id: trips.id }).from(trips).where(eq(trips.id, params.id)).for("update").limit(1);
          if (!trip) return null;
          const items = await tx.select({ placeId: tripItems.placeId }).from(tripItems).where(eq(tripItems.tripId, params.id));
          const keys = await detachEntityMedia(tx, "trip", [params.id]);
          await tx.delete(trips).where(eq(trips.id, params.id));
          await syncPlaceInclusionCounts(tx, [...new Set(items.map((i) => i.placeId))]);
          await audit(tx, user.userId, "trip.delete", "trip", params.id, body.reason);
          return { keys };
        });
        if (!result) return status(404, apiError("trip_not_found", "ไม่พบทริปนี้"));
        await deleteObjects(result.keys);
        await invalidateContent();
        return { ok: true as const, deletedObjects: result.keys.length };
      },
      { admin: true, params: idParams, body: adminDeleteTripBodySchema },
    )
    // ---------------------------------------------------------------- users
    .get(
      "/users",
      async ({ query }) => {
        const where = and(
          query.role ? eq(users.role, query.role) : undefined,
          query.banned ? eq(users.isBanned, query.banned === "true") : undefined,
          query.q ? or(ilike(users.email, likePattern(query.q)), ilike(users.name, likePattern(query.q))) : undefined,
        );
        const [countRow] = await db.select({ total: sql<number>`count(*)::int` }).from(users).where(where);
        const rows = await db
          .select({
            user: users,
            tripsCount: sql<number>`(SELECT count(*)::int FROM ${trips} WHERE ${trips.userId} = ${users.id})`,
            placesSubmitted: sql<number>`(SELECT count(*)::int FROM ${places} WHERE ${places.submittedByUserId} = ${users.id})`,
          })
          .from(users)
          .where(where)
          .orderBy(desc(users.createdAt))
          .limit(query.limit)
          .offset((query.page - 1) * query.limit);
        const items: AdminUserRowDTO[] = rows.map(({ user: u, tripsCount, placesSubmitted }) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          avatarUrl: u.avatarUrl,
          role: u.role,
          isBanned: u.isBanned,
          banReason: u.banReason,
          bannedAt: iso(u.bannedAt),
          createdAt: u.createdAt.toISOString(),
          tripsCount: Number(tripsCount),
          placesSubmitted: Number(placesSubmitted),
        }));
        return paginated(items, query.page, query.limit, Number(countRow?.total ?? 0));
      },
      { admin: true, query: adminUsersQuerySchema },
    )
    .post(
      "/users/:id/ban",
      async ({ params, body, user, status }) => {
        if (params.id === user.userId) return status(409, apiError("conflict", "ไม่สามารถระงับบัญชีของตัวเองได้"));
        const [updated] = await db
          .update(users)
          .set({
            isBanned: body.banned,
            banReason: body.banned ? (body.reason ?? null) : null,
            bannedAt: body.banned ? new Date() : null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, params.id))
          .returning({ id: users.id, isBanned: users.isBanned });
        if (!updated) return status(404, apiError("user_not_found", "ไม่พบผู้ใช้นี้"));
        // Redis first-class enforcement: the ban set is checked on every request.
        await sessions.setBanned(params.id, body.banned);
        const revoked = body.banned ? await sessions.destroyAllForUser(params.id) : 0;
        await audit(db, user.userId, body.banned ? "user.ban" : "user.unban", "user", params.id, body.reason ?? null);
        return { ok: true as const, isBanned: updated.isBanned, revokedSessions: revoked };
      },
      { admin: true, params: idParams, body: banBodySchema },
    )
    .post(
      "/users/:id/role",
      async ({ params, body, user, status }) => {
        const result = await db.transaction(async (tx) => {
          const [target] = await tx.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, params.id)).for("update").limit(1);
          if (!target) return { code: 404 as const };
          if (target.role === "admin" && body.role === "member") {
            const [admins] = await tx.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, "admin"), eq(users.isBanned, false)));
            if (Number(admins?.n ?? 0) <= 1) return { code: 409 as const };
          }
          await tx.update(users).set({ role: body.role, updatedAt: new Date() }).where(eq(users.id, params.id));
          await audit(tx, user.userId, `user.role.${body.role}`, "user", params.id);
          return { code: 200 as const };
        });
        if (result.code === 404) return status(404, apiError("user_not_found", "ไม่พบผู้ใช้นี้"));
        if (result.code === 409) return status(409, apiError("last_admin", "ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน"));
        const updatedSessions = await sessions.updateRoleForUser(params.id, body.role);
        return { ok: true as const, role: body.role, updatedSessions };
      },
      { admin: true, params: idParams, body: roleBodySchema },
    );
}
