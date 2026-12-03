import { doublePrecision, index, integer, pgTable, serial, smallint, text, varchar } from "drizzle-orm/pg-core";
import { regionCodeEnum } from "./enums";

export const regions = pgTable("regions", {
  id: serial("id").primaryKey(),
  code: regionCodeEnum("code").notNull().unique(),
  nameTh: varchar("name_th", { length: 120 }).notNull(),
  nameEn: varchar("name_en", { length: 120 }).notNull(),
  colorHex: varchar("color_hex", { length: 7 }).notNull(),
  displayOrder: smallint("display_order").notNull(),
});

export const provinces = pgTable(
  "provinces",
  {
    id: serial("id").primaryKey(),
    regionId: integer("region_id")
      .notNull()
      .references(() => regions.id, { onDelete: "restrict" }),
    isoCode: varchar("iso_code", { length: 8 }).notNull().unique(),
    nameTh: varchar("name_th", { length: 120 }).notNull(),
    nameEn: varchar("name_en", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull().unique(),
    svgPathId: varchar("svg_path_id", { length: 16 }).notNull().unique(),
    centerLat: doublePrecision("center_lat").notNull(),
    centerLng: doublePrecision("center_lng").notNull(),
    heroImageUrl: text("hero_image_url"),
    overviewTh: text("overview_th").notNull().default(""),
    bestSeasonTh: text("best_season_th").notNull().default(""),
  },
  (t) => [index("provinces_region_idx").on(t.regionId)],
);

export type RegionRow = typeof regions.$inferSelect;
export type ProvinceRow = typeof provinces.$inferSelect;
