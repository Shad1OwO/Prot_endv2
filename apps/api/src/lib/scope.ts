import { and, eq, places, provinces, regions, sql, type Database, type SQL } from "@tourism/db";
import type { PlaceCategory, RegionCode } from "@tourism/shared";

/** Filters expressed on `places` columns only, so they also work in COUNT(*) queries without joins. */
export function placeScope(opts: {
  category?: PlaceCategory;
  provinceId?: number;
  regionCode?: RegionCode;
  approvedOnly?: boolean;
}): SQL | undefined {
  return and(
    opts.approvedOnly === false ? undefined : eq(places.status, "approved"),
    opts.category ? eq(places.category, opts.category) : undefined,
    opts.provinceId !== undefined ? eq(places.provinceId, opts.provinceId) : undefined,
    opts.regionCode
      ? sql`${places.provinceId} IN (SELECT ${provinces.id} FROM ${provinces} INNER JOIN ${regions} ON ${regions.id} = ${provinces.regionId} WHERE ${regions.code} = ${opts.regionCode})`
      : undefined,
  );
}

export async function findProvinceBySlug(db: Database, slug: string) {
  const [row] = await db
    .select({
      id: provinces.id,
      isoCode: provinces.isoCode,
      slug: provinces.slug,
      nameTh: provinces.nameTh,
      nameEn: provinces.nameEn,
      centerLat: provinces.centerLat,
      centerLng: provinces.centerLng,
      svgPathId: provinces.svgPathId,
      heroImageUrl: provinces.heroImageUrl,
      overviewTh: provinces.overviewTh,
      bestSeasonTh: provinces.bestSeasonTh,
      regionCode: regions.code,
      regionNameTh: regions.nameTh,
      regionColorHex: regions.colorHex,
    })
    .from(provinces)
    .innerJoin(regions, eq(provinces.regionId, regions.id))
    .where(eq(provinces.slug, slug))
    .limit(1);
  return row ?? null;
}
