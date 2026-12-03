import { sql } from "drizzle-orm";
import {
  check,
  customType,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { placeCategoryEnum, placeStatusEnum } from "./enums";
import { provinces } from "./geography";
import { users } from "./users";

/** PostGIS `geography(Point, 4326)`. Read back as EWKB hex; we always select lat/lng columns instead. */
export const geographyPoint = customType<{ data: string; driverData: string }>({
  dataType() {
    return "geography(Point, 4326)";
  },
});

export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provinceId: integer("province_id")
      .notNull()
      .references(() => provinces.id, { onDelete: "restrict" }),
    districtName: varchar("district_name", { length: 120 }).notNull(),
    nameTh: varchar("name_th", { length: 200 }).notNull(),
    nameEn: varchar("name_en", { length: 200 }),
    slug: varchar("slug", { length: 200 }).notNull().unique(),
    category: placeCategoryEnum("category").notNull(),
    descriptionTh: text("description_th").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    /**
     * Derived from latitude/longitude by Postgres so the two can never drift.
     * GIST-indexed for ST_DWithin / ST_Distance.
     */
    location: geographyPoint("location")
      .notNull()
      .generatedAlwaysAs(sql`(ST_SetSRID(ST_MakePoint(longitude, latitude), 4326))::geography`),
    estimatedCostMin: integer("estimated_cost_min").notNull().default(0),
    estimatedCostMax: integer("estimated_cost_max").notNull().default(0),
    openingHours: varchar("opening_hours", { length: 200 }),
    coverImageUrl: text("cover_image_url"),
    status: placeStatusEnum("status").notNull().default("approved"),
    submittedByUserId: uuid("submitted_by_user_id").references(() => users.id, { onDelete: "set null" }),
    likesCount: integer("likes_count").notNull().default(0),
    tripInclusionsCount: integer("trip_inclusions_count").notNull().default(0),
    viewsCount: integer("views_count").notNull().default(0),
    popularityScore: doublePrecision("popularity_score").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("places_province_idx").on(t.provinceId),
    index("places_category_idx").on(t.category),
    index("places_status_idx").on(t.status),
    index("places_popularity_idx").on(t.popularityScore.desc()),
    index("places_location_gist_idx").using("gist", t.location),
    index("places_tags_gin_idx").using("gin", t.tags),
    index("places_name_trgm_idx").using("gin", sql`${t.nameTh} gin_trgm_ops`),
    index("places_name_en_trgm_idx").using("gin", sql`lower(coalesce(${t.nameEn}, '')) gin_trgm_ops`),
    check("places_cost_range_chk", sql`${t.estimatedCostMax} >= ${t.estimatedCostMin} AND ${t.estimatedCostMin} >= 0`),
    check("places_lat_chk", sql`${t.latitude} BETWEEN 5.5 AND 20.6`),
    check("places_lng_chk", sql`${t.longitude} BETWEEN 97.2 AND 105.75`),
  ],
);

export const placeLikes = pgTable(
  "place_likes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.placeId] }), index("place_likes_place_idx").on(t.placeId)],
);

export type PlaceRow = typeof places.$inferSelect;
export type NewPlaceRow = typeof places.$inferInsert;
