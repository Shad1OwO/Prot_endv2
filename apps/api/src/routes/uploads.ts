import { Elysia } from "elysia";
import { z } from "zod";
import { and, eq, mediaAssets, places, trips } from "@tourism/db";
import {
  MIME_EXTENSION,
  PRESIGN_EXPIRES_SECONDS,
  presignBodySchema,
  uuidSchema,
  type PresignResultDTO,
  type UploadStatusDTO,
} from "@tourism/shared";
import type { AppDeps } from "../context";
import { apiError } from "../lib/http";
import { UPLOAD_RATE_LIMIT, hitRateLimit } from "../plugins/rate-limit";
import { rbacPlugin } from "../plugins/rbac";

const mediaParams = z.object({ mediaId: uuidSchema });

function toStatus(row: typeof mediaAssets.$inferSelect): UploadStatusDTO {
  return {
    mediaId: row.id,
    scanStatus: row.scanStatus,
    publicUrl: row.scanStatus === "clean" ? row.publicUrl : null,
    rejectionReason: row.rejectionReason,
  };
}

/**
 * Browser → R2 direct uploads. Files always land in `quarantine/` first; only the
 * worker (after a clean ClamAV verdict) copies them to `public/` and sets publicUrl.
 */
export function uploadsRoutes(deps: AppDeps) {
  const { db, redis, storage, queues } = deps;

  return new Elysia({ prefix: "/api/v1/uploads" })
    .use(rbacPlugin(deps))
    .post(
      "/presign",
      async ({ body, user, ip, status }) => {
        if (!storage.configured) return status(503, apiError("storage_unavailable", "ระบบอัปโหลดรูปภาพยังไม่พร้อมใช้งาน"));
        const limit = await hitRateLimit(redis, UPLOAD_RATE_LIMIT, ip);
        if (!limit.allowed) return status(429, apiError("rate_limited", "อัปโหลดถี่เกินไป กรุณาลองใหม่ภายหลัง"));

        if (body.entityId) {
          if (body.entityType === "trip") {
            const [trip] = await db.select({ userId: trips.userId }).from(trips).where(eq(trips.id, body.entityId)).limit(1);
            if (!trip) return status(404, apiError("trip_not_found", "ไม่พบทริปนี้"));
            if (trip.userId !== user.userId) return status(403, apiError("forbidden", "อัปโหลดรูปได้เฉพาะทริปของคุณ"));
          } else {
            const [place] = await db
              .select({ status: places.status, submittedBy: places.submittedByUserId })
              .from(places)
              .where(eq(places.id, body.entityId))
              .limit(1);
            if (!place) return status(404, apiError("place_not_found", "ไม่พบสถานที่นี้"));
            const allowed = place.status === "approved" || place.submittedBy === user.userId || user.role === "admin";
            if (!allowed) return status(403, apiError("forbidden", "ไม่สามารถอัปโหลดรูปให้สถานที่นี้ได้"));
          }
        }

        const id = crypto.randomUUID();
        const objectKey = `quarantine/${id}.${MIME_EXTENSION[body.mimeType]}`;
        const uploadUrl = await storage.presignPut(objectKey, body.mimeType, body.sizeBytes);
        await db.insert(mediaAssets).values({
          id,
          uploaderUserId: user.userId,
          entityType: body.entityType,
          entityId: body.entityId ?? null,
          quarantineKey: objectKey,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
          originalFileName: body.fileName.slice(0, 200),
          scanStatus: "pending_upload",
        });
        return {
          mediaId: id,
          uploadUrl,
          objectKey,
          expiresIn: PRESIGN_EXPIRES_SECONDS,
          requiredHeaders: { "Content-Type": body.mimeType },
        } satisfies PresignResultDTO;
      },
      { member: true, body: presignBodySchema },
    )
    .post(
      "/:mediaId/complete",
      async ({ params, user, status }) => {
        const [row] = await db
          .select()
          .from(mediaAssets)
          .where(and(eq(mediaAssets.id, params.mediaId), eq(mediaAssets.uploaderUserId, user.userId)))
          .limit(1);
        if (!row) return status(404, apiError("media_not_found", "ไม่พบไฟล์นี้"));
        if (row.scanStatus !== "pending_upload") return toStatus(row);
        const [updated] = await db
          .update(mediaAssets)
          .set({ scanStatus: "scanning", updatedAt: new Date() })
          .where(and(eq(mediaAssets.id, row.id), eq(mediaAssets.scanStatus, "pending_upload")))
          .returning();
        await queues.enqueueMediaScan(row.id);
        return toStatus(updated ?? { ...row, scanStatus: "scanning" });
      },
      { member: true, params: mediaParams },
    )
    .get(
      "/:mediaId/status",
      async ({ params, user, status }) => {
        const [row] = await db
          .select()
          .from(mediaAssets)
          .where(and(eq(mediaAssets.id, params.mediaId), eq(mediaAssets.uploaderUserId, user.userId)))
          .limit(1);
        if (!row) return status(404, apiError("media_not_found", "ไม่พบไฟล์นี้"));
        return toStatus(row);
      },
      { member: true, params: mediaParams },
    );
}
