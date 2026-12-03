import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { BudgetBreakdown } from "@tourism/shared";
import { tripVisibilityEnum } from "./enums";
import { provinces } from "./geography";
import { places } from "./places";
import { users } from "./users";

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    primaryProvinceId: integer("primary_province_id")
      .notNull()
      .references(() => provinces.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 200 }).notNull().unique(),
    visibility: tripVisibilityEnum("visibility").notNull().default("private"),
    daysCount: integer("days_count").notNull().default(1),
    nightsCount: integer("nights_count").notNull().default(0),
    accommodationName: varchar("accommodation_name", { length: 200 }),
    accommodationCost: integer("accommodation_cost"),
    totalBudget: integer("total_budget"),
    budgetBreakdown: jsonb("budget_breakdown").$type<BudgetBreakdown>(),
    summaryReview: text("summary_review"),
    coverImageUrl: text("cover_image_url"),
    clonedFromTripId: uuid("cloned_from_trip_id").references((): AnyPgColumn => trips.id, {
      onDelete: "set null",
    }),
    likesCount: integer("likes_count").notNull().default(0),
    clonesCount: integer("clones_count").notNull().default(0),
    viewsCount: integer("views_count").notNull().default(0),
    trendingScore: doublePrecision("trending_score").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("trips_user_idx").on(t.userId),
    index("trips_primary_province_idx").on(t.primaryProvinceId),
    index("trips_visibility_idx").on(t.visibility),
    index("trips_trending_idx").on(t.trendingScore.desc()),
    check("trips_days_chk", sql`${t.daysCount} >= 1 AND ${t.nightsCount} >= 0 AND ${t.nightsCount} <= ${t.daysCount}`),
    check("trips_money_chk", sql`coalesce(${t.totalBudget}, 0) >= 0 AND coalesce(${t.accommodationCost}, 0) >= 0`),
  ],
);

export const tripProvinces = pgTable(
  "trip_provinces",
  {
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    provinceId: integer("province_id")
      .notNull()
      .references(() => provinces.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.provinceId] }), index("trip_provinces_province_idx").on(t.provinceId)],
);

export const tripItems = pgTable(
  "trip_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "restrict" }),
    dayNumber: integer("day_number").notNull(),
    sortOrder: integer("sort_order").notNull(),
    visitNote: text("visit_note"),
    spentAmount: integer("spent_amount"),
  },
  (t) => [
    index("trip_items_trip_idx").on(t.tripId, t.dayNumber, t.sortOrder),
    index("trip_items_place_idx").on(t.placeId),
    check("trip_items_day_chk", sql`${t.dayNumber} >= 1 AND ${t.sortOrder} >= 0`),
    check("trip_items_spent_chk", sql`coalesce(${t.spentAmount}, 0) >= 0`),
  ],
);

export const tripLikes = pgTable(
  "trip_likes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tripId] }), index("trip_likes_trip_idx").on(t.tripId)],
);

export type TripRow = typeof trips.$inferSelect;
export type NewTripRow = typeof trips.$inferInsert;
export type TripItemRow = typeof tripItems.$inferSelect;
