import { index, integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { mediaEntityTypeEnum, scanStatusEnum } from "./enums";
import { users } from "./users";

/**
 * Every upload starts in R2 `quarantine/{id}.{ext}` (pending_upload -> scanning),
 * and is promoted to `public/{entityType}/{id}.{ext}` only after ClamAV says clean.
 * `entity_id` is nullable while a place proposal is still being written.
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploaderUserId: uuid("uploader_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityType: mediaEntityTypeEnum("entity_type").notNull(),
    entityId: uuid("entity_id"),
    quarantineKey: text("quarantine_key"),
    publicKey: text("public_key"),
    publicUrl: text("public_url"),
    mimeType: varchar("mime_type", { length: 64 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    originalFileName: varchar("original_file_name", { length: 200 }),
    scanStatus: scanStatusEnum("scan_status").notNull().default("pending_upload"),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("media_entity_idx").on(t.entityType, t.entityId),
    index("media_uploader_idx").on(t.uploaderUserId),
    index("media_scan_status_idx").on(t.scanStatus),
  ],
);

export type MediaAssetRow = typeof mediaAssets.$inferSelect;
