import { and, eq, isNull, mediaAssets, places, trips, type Database } from "@tourism/db";
import { CONTENT_CACHE_INVALIDATION, MIME_EXTENSION, invalidateCaches, type AllowedImageMime, type MediaScanJobData } from "@tourism/shared";
import { sniffImageMime, type ScanVerdict } from "../lib/clamav";
import type { ResultStore } from "../lib/redis";
import type { WorkerStorage } from "../lib/r2-worker";
import { ObjectTooLargeError } from "../lib/r2-worker";
import type { WorkerMetrics } from "../lib/telemetry";

export interface MediaScanDeps {
  db: Database;
  storage: WorkerStorage;
  cache: ResultStore;
  metrics: WorkerMetrics;
  scan(bytes: Uint8Array): Promise<ScanVerdict>;
  /** Development only (CLAMAV_BYPASS_DEV=true and NODE_ENV !== production). */
  clamavBypass: boolean;
}

export type MediaScanOutcome = "clean" | "infected" | "invalid" | "missing" | "skipped";

async function reject(deps: MediaScanDeps, mediaId: string, reason: string, quarantineKey: string | null) {
  await deps.db
    .update(mediaAssets)
    .set({ scanStatus: "rejected", rejectionReason: reason, updatedAt: new Date() })
    .where(eq(mediaAssets.id, mediaId));
  if (quarantineKey) {
    await deps.storage.remove(quarantineKey).catch((error: unknown) => console.error("[media-scan] could not delete", quarantineKey, error));
  }
}

/**
 * quarantine/{id}.{ext} → ClamAV INSTREAM → public/{entity}/{id}.{ext}.
 * Connection errors throw so BullMQ retries with exponential backoff (ClamAV can
 * take a minute to load signatures after a cold start).
 */
export async function processMediaScan(deps: MediaScanDeps, data: MediaScanJobData): Promise<MediaScanOutcome> {
  const [media] = await deps.db.select().from(mediaAssets).where(eq(mediaAssets.id, data.mediaId)).limit(1);
  if (!media || media.scanStatus !== "scanning" || !media.quarantineKey) return "skipped";

  let bytes: Uint8Array | null;
  try {
    bytes = await deps.storage.read(media.quarantineKey);
  } catch (error) {
    if (error instanceof ObjectTooLargeError) {
      await reject(deps, media.id, "ไฟล์มีขนาดเกิน 8 MB", media.quarantineKey);
      deps.metrics.mediaScanCompleted("invalid");
      return "invalid";
    }
    throw error;
  }
  if (!bytes) {
    await reject(deps, media.id, "ไม่พบไฟล์ที่อัปโหลด กรุณาอัปโหลดใหม่", null);
    deps.metrics.mediaScanCompleted("missing");
    return "missing";
  }

  const sniffed = sniffImageMime(bytes);
  if (!sniffed || sniffed !== media.mimeType) {
    await reject(deps, media.id, "ไฟล์ไม่ใช่รูปภาพ JPEG/PNG/WEBP ที่ถูกต้อง", media.quarantineKey);
    deps.metrics.mediaScanCompleted("invalid");
    return "invalid";
  }

  if (deps.clamavBypass) {
    console.warn(`[media-scan] CLAMAV_BYPASS_DEV: ${media.id} promoted WITHOUT a virus scan (development only)`);
  } else {
    const verdict = await deps.scan(bytes);
    if (verdict.status === "infected") {
      await reject(deps, media.id, `ตรวจพบมัลแวร์ (${verdict.signature})`, media.quarantineKey);
      deps.metrics.mediaScanCompleted("infected");
      return "infected";
    }
  }

  const publicKey = `public/${media.entityType}/${media.id}.${MIME_EXTENSION[sniffed as AllowedImageMime]}`;
  await deps.storage.promote(media.quarantineKey, publicKey, sniffed);
  const publicUrl = deps.storage.publicUrl(publicKey);
  await deps.db
    .update(mediaAssets)
    .set({ scanStatus: "clean", publicKey, publicUrl, quarantineKey: null, rejectionReason: null, updatedAt: new Date() })
    .where(eq(mediaAssets.id, media.id));

  // The first clean photo becomes the cover when the entity has none yet.
  if (media.entityId) {
    if (media.entityType === "place") {
      const updated = await deps.db
        .update(places)
        .set({ coverImageUrl: publicUrl, updatedAt: new Date() })
        .where(and(eq(places.id, media.entityId), isNull(places.coverImageUrl)))
        .returning({ status: places.status });
      if (updated[0]?.status === "approved") await invalidateCaches(deps.cache, CONTENT_CACHE_INVALIDATION);
    } else {
      const updated = await deps.db
        .update(trips)
        .set({ coverImageUrl: publicUrl })
        .where(and(eq(trips.id, media.entityId), isNull(trips.coverImageUrl)))
        .returning({ visibility: trips.visibility });
      if (updated[0]?.visibility === "public") await invalidateCaches(deps.cache, CONTENT_CACHE_INVALIDATION);
    }
  }
  deps.metrics.mediaScanCompleted("clean");
  return "clean";
}

/** Called once BullMQ has used every attempt: the user must not poll forever. */
export async function markScanAbandoned(db: Database, mediaId: string): Promise<void> {
  await db
    .update(mediaAssets)
    .set({ scanStatus: "rejected", rejectionReason: "ระบบสแกนไม่พร้อมใช้งาน กรุณาอัปโหลดใหม่ภายหลัง", updatedAt: new Date() })
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.scanStatus, "scanning")));
}
