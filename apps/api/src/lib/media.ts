import { and, asc, eq, inArray, mediaAssets, type DbOrTx } from "@tourism/db";
import type { MediaDTO, MediaEntityType } from "@tourism/shared";

export function toMediaDTO(row: typeof mediaAssets.$inferSelect): MediaDTO {
  return {
    id: row.id,
    publicUrl: row.scanStatus === "clean" ? row.publicUrl : null,
    mimeType: row.mimeType,
    scanStatus: row.scanStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Only scanned-clean media is ever shown publicly. */
export async function cleanGallery(db: DbOrTx, entityType: MediaEntityType, entityId: string): Promise<MediaDTO[]> {
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.entityType, entityType), eq(mediaAssets.entityId, entityId), eq(mediaAssets.scanStatus, "clean")))
    .orderBy(asc(mediaAssets.createdAt))
    .limit(40);
  return rows.map(toMediaDTO);
}

/**
 * Binds uploads the caller owns to an entity. Media owned by someone else, or of
 * another entity type, is silently ignored (never re-parented).
 */
export async function attachMedia(
  db: DbOrTx,
  uploaderUserId: string,
  mediaIds: string[],
  entityType: MediaEntityType,
  entityId: string,
): Promise<(typeof mediaAssets.$inferSelect)[]> {
  if (mediaIds.length === 0) return [];
  return db
    .update(mediaAssets)
    .set({ entityId, updatedAt: new Date() })
    .where(
      and(
        inArray(mediaAssets.id, mediaIds),
        eq(mediaAssets.uploaderUserId, uploaderUserId),
        eq(mediaAssets.entityType, entityType),
      ),
    )
    .returning();
}
