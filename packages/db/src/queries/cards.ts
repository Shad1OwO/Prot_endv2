/**
 * Reusable SELECT shapes + row->DTO mappers for place and trip cards, so the API,
 * worker and seed all produce identical DTOs.
 */
import { eq, sql, type SQL } from "drizzle-orm";
import type { PlaceCardDTO, TripLogCardDTO } from "@tourism/shared";
import type { DbOrTx } from "../client";
import { places, provinces, regions, trips, users } from "../schema";

export const placeCardFields = {
  id: places.id,
  slug: places.slug,
  nameTh: places.nameTh,
  nameEn: places.nameEn,
  category: places.category,
  districtName: places.districtName,
  provinceId: places.provinceId,
  provinceSlug: provinces.slug,
  provinceNameTh: provinces.nameTh,
  regionCode: regions.code,
  latitude: places.latitude,
  longitude: places.longitude,
  coverImageUrl: places.coverImageUrl,
  estimatedCostMin: places.estimatedCostMin,
  estimatedCostMax: places.estimatedCostMax,
  tags: places.tags,
  likesCount: places.likesCount,
  tripInclusionsCount: places.tripInclusionsCount,
  popularityScore: places.popularityScore,
};

export function selectPlaceCards(db: DbOrTx) {
  return db
    .select(placeCardFields)
    .from(places)
    .innerJoin(provinces, eq(places.provinceId, provinces.id))
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .$dynamic();
}

export function selectPlaceCardsWithDistance(db: DbOrTx, distanceKm: SQL<number>) {
  return db
    .select({ ...placeCardFields, distanceKm })
    .from(places)
    .innerJoin(provinces, eq(places.provinceId, provinces.id))
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .$dynamic();
}

export type PlaceCardRow = {
  [K in keyof typeof placeCardFields]: (typeof placeCardFields)[K]["_"]["notNull"] extends true
    ? (typeof placeCardFields)[K]["_"]["data"]
    : (typeof placeCardFields)[K]["_"]["data"] | null;
};

export function toPlaceCard(row: PlaceCardRow, distanceKm: number | null = null): PlaceCardDTO {
  return {
    id: row.id,
    slug: row.slug,
    nameTh: row.nameTh,
    nameEn: row.nameEn,
    category: row.category,
    districtName: row.districtName,
    provinceId: row.provinceId,
    provinceSlug: row.provinceSlug,
    provinceNameTh: row.provinceNameTh,
    regionCode: row.regionCode,
    latitude: row.latitude,
    longitude: row.longitude,
    coverImageUrl: row.coverImageUrl,
    estimatedCostMin: row.estimatedCostMin,
    estimatedCostMax: row.estimatedCostMax,
    tags: row.tags,
    likesCount: row.likesCount,
    tripInclusionsCount: row.tripInclusionsCount,
    popularityScore: row.popularityScore,
    distanceKm: distanceKm === null || distanceKm === undefined ? null : Number(distanceKm),
  };
}

const stopsCountSql = sql<number>`(SELECT count(*)::int FROM trip_items ti WHERE ti.trip_id = ${trips.id})`;

export const tripCardFields = {
  id: trips.id,
  slug: trips.slug,
  title: trips.title,
  visibility: trips.visibility,
  coverImageUrl: trips.coverImageUrl,
  provinceId: provinces.id,
  provinceSlug: provinces.slug,
  provinceNameTh: provinces.nameTh,
  regionCode: regions.code,
  daysCount: trips.daysCount,
  nightsCount: trips.nightsCount,
  totalBudget: trips.totalBudget,
  accommodationName: trips.accommodationName,
  likesCount: trips.likesCount,
  clonesCount: trips.clonesCount,
  viewsCount: trips.viewsCount,
  trendingScore: trips.trendingScore,
  stopsCount: stopsCountSql,
  publishedAt: trips.publishedAt,
  updatedAt: trips.updatedAt,
  authorId: users.id,
  authorName: users.name,
  authorAvatarUrl: users.avatarUrl,
};

export function selectTripCards(db: DbOrTx) {
  return db
    .select(tripCardFields)
    .from(trips)
    .innerJoin(provinces, eq(trips.primaryProvinceId, provinces.id))
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .innerJoin(users, eq(trips.userId, users.id))
    .$dynamic();
}

export interface TripCardRow {
  id: string;
  slug: string;
  title: string;
  visibility: "private" | "public";
  coverImageUrl: string | null;
  provinceId: number;
  provinceSlug: string;
  provinceNameTh: string;
  regionCode: PlaceCardDTO["regionCode"];
  daysCount: number;
  nightsCount: number;
  totalBudget: number | null;
  accommodationName: string | null;
  likesCount: number;
  clonesCount: number;
  viewsCount: number;
  trendingScore: number;
  stopsCount: number;
  publishedAt: Date | null;
  updatedAt: Date;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
}

export function toTripCard(row: TripCardRow): TripLogCardDTO {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    visibility: row.visibility,
    coverImageUrl: row.coverImageUrl,
    primaryProvince: {
      id: row.provinceId,
      slug: row.provinceSlug,
      nameTh: row.provinceNameTh,
      regionCode: row.regionCode,
    },
    daysCount: row.daysCount,
    nightsCount: row.nightsCount,
    totalBudget: row.totalBudget,
    accommodationName: row.accommodationName,
    likesCount: row.likesCount,
    clonesCount: row.clonesCount,
    viewsCount: row.viewsCount,
    trendingScore: row.trendingScore,
    stopsCount: Number(row.stopsCount),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
    author: { id: row.authorId, name: row.authorName, avatarUrl: row.authorAvatarUrl },
  };
}
