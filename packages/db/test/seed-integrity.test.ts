import { describe, expect, test } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  CATEGORY_BY_CODE,
  PROVINCES,
  PROVINCE_BY_SLUG,
  isInsideThailandBounds,
  isPlaceCategory,
} from "@tourism/shared";
import { PROVINCE_SHAPES } from "@tourism/shared/map";
import {
  PLACE_IMAGES,
  PROVINCE_COPY,
  SEED_AUTHORS,
  SEED_CLONES,
  SEED_PLACES,
  SEED_PLACE_LIKES,
  SEED_TRIPS,
  SEED_TRIP_LIKES,
} from "../src/seed/data";
import { distanceKmSql, makePointGeography, nearPointWhere, withinRadiusSql } from "../src/queries/spatial";
import { placePopularity, tripTrending } from "../src/queries/trending";

const placeBySlug = new Map(SEED_PLACES.map((p) => [p.slug, p]));

describe("seed places", () => {
  test("at least 80 places, unique slugs", () => {
    expect(SEED_PLACES.length).toBeGreaterThanOrEqual(80);
    expect(new Set(SEED_PLACES.map((p) => p.slug)).size).toBe(SEED_PLACES.length);
  });

  test("zero foreign places: every coordinate is inside Thailand and its province's bounds", () => {
    for (const p of SEED_PLACES) {
      expect(isInsideThailandBounds(p.lat, p.lng)).toBe(true);
      const province = PROVINCE_BY_SLUG.get(p.provinceSlug);
      expect(province).toBeDefined();
      const [w, s, e, n] = PROVINCE_SHAPES[province!.isoCode]!.geoBounds;
      const margin = 0.05; // islands/sandbars slightly outside the simplified mainland polygon
      const inside = p.lng >= w - margin && p.lng <= e + margin && p.lat >= s - margin && p.lat <= n + margin;
      if (!inside) throw new Error(`${p.slug} is outside ${p.provinceSlug}`);
    }
  });

  test("every category is valid and restaurants really are restaurants", () => {
    for (const p of SEED_PLACES) expect(isPlaceCategory(p.category)).toBe(true);
    const restaurants = SEED_PLACES.filter((p) => p.category === "restaurant");
    expect(restaurants.length).toBeGreaterThanOrEqual(8);
    for (const r of restaurants) {
      expect(r.category).toBe("restaurant");
      // No beaches, temples or waterfalls hiding in the restaurant filter.
      expect(r.tags.some((t) => ["ชายหาด", "วัด", "น้ำตก", "อุทยาน"].includes(t))).toBe(false);
    }
    for (const c of Object.keys(CATEGORY_BY_CODE)) {
      expect(SEED_PLACES.filter((p) => p.category === c).length).toBeGreaterThan(0);
    }
  });

  test("no approved province is empty: all 77 provinces have at least one approved place", () => {
    const covered = new Set(SEED_PLACES.filter((p) => p.status !== "pending").map((p) => p.provinceSlug));
    for (const p of PROVINCES) expect(covered.has(p.slug)).toBe(true);
  });

  test("12+ flagship provinces have multiple categories", () => {
    const byProvince = new Map<string, Set<string>>();
    for (const p of SEED_PLACES) {
      if (!byProvince.has(p.provinceSlug)) byProvince.set(p.provinceSlug, new Set());
      byProvince.get(p.provinceSlug)!.add(p.category);
    }
    expect([...byProvince.values()].filter((cats) => cats.size >= 2).length).toBeGreaterThanOrEqual(12);
  });

  test("cost ranges are sane", () => {
    for (const p of SEED_PLACES) {
      expect(p.costMin).toBeGreaterThanOrEqual(0);
      expect(p.costMax).toBeGreaterThanOrEqual(p.costMin);
    }
  });

  test("images only for known places, all hosted on Wikimedia", () => {
    for (const [slug, img] of Object.entries(PLACE_IMAGES)) {
      expect(placeBySlug.has(slug)).toBe(true);
      expect(/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(img.url)).toBe(true);
      expect(img.url).not.toContain("utm_");
    }
  });

  test("every province has hub copy", () => {
    for (const p of PROVINCES) {
      const copy = PROVINCE_COPY[p.slug];
      expect(copy).toBeDefined();
      expect(copy![0].length).toBeGreaterThan(20);
    }
  });
});

describe("seed community trips", () => {
  test("at least 6 public logs including the required flagship titles", () => {
    expect(SEED_TRIPS.length).toBeGreaterThanOrEqual(6);
    const titles = SEED_TRIPS.map((t) => t.title).join("\n");
    expect(titles).toContain("ภูกระดึง 3 วัน 2 คืน");
    expect(titles).toContain("เชียงใหม่สายคาเฟ่ & แม่กำปอง 3 วัน 2 คืน");
    expect(titles).toContain("กระบี่–ไร่เลย์ ทะเลแหวก 4 วัน 3 คืน");
    expect(titles).toContain("อยุธยา One Day Trip ไหว้พระ กินกุ้งเผา");
  });

  test("every trip item references a valid, approved place in Thailand", () => {
    for (const t of SEED_TRIPS) {
      for (const stop of t.days.flat()) {
        const place = placeBySlug.get(stop.place);
        if (!place) throw new Error(`${t.slug} -> unknown place ${stop.place}`);
        expect(place.status ?? "approved").toBe("approved");
        expect(isInsideThailandBounds(place.lat, place.lng)).toBe(true);
      }
    }
  });

  test("day structure matches daysCount and budgets add up", () => {
    for (const t of SEED_TRIPS) {
      expect(t.days.length).toBe(t.daysCount);
      expect(t.nightsCount).toBeLessThanOrEqual(t.daysCount);
      const b = t.budgetBreakdown;
      expect(b.food + b.stay + b.transport + b.activities + b.other).toBe(t.totalBudget);
      if (t.nightsCount > 0) expect(t.accommodationName?.length ?? 0).toBeGreaterThan(2);
      expect(t.summaryReview.length).toBeGreaterThanOrEqual(30);
    }
  });

  test("engagement rows reference real authors, places and trips", () => {
    const authors = new Set(SEED_AUTHORS.map((a) => a.key));
    const tripSlugs = new Set(SEED_TRIPS.map((t) => t.slug));
    for (const [k, slugs] of Object.entries(SEED_PLACE_LIKES)) {
      expect(authors.has(k)).toBe(true);
      for (const s of slugs) expect(placeBySlug.has(s)).toBe(true);
    }
    for (const [k, slugs] of Object.entries(SEED_TRIP_LIKES)) {
      expect(authors.has(k)).toBe(true);
      for (const s of slugs) expect(tripSlugs.has(s)).toBe(true);
    }
    for (const c of SEED_CLONES) expect(tripSlugs.has(c.sourceSlug)).toBe(true);
    for (const a of SEED_AUTHORS) expect(a.email.endsWith("@example.com")).toBe(true);
  });
});

describe("spatial SQL builders", () => {
  const dialect = new PgDialect();

  test("ST_MakePoint binds lng then lat as parameters (no interpolation)", () => {
    const q = dialect.sqlToQuery(makePointGeography(13.7563, 100.5018));
    expect(q.sql).toBe("ST_SetSRID(ST_MakePoint($1::float8, $2::float8), 4326)::geography");
    expect(q.params).toEqual([100.5018, 13.7563]);
  });

  test("ST_DWithin converts km to metres", () => {
    const q = dialect.sqlToQuery(withinRadiusSql(18.79, 98.98, 10));
    expect(q.sql).toContain('ST_DWithin("places"."location"');
    expect(q.params).toEqual([98.98, 18.79, 10000]);
  });

  test("distance in km rounded to 2 decimals", () => {
    const q = dialect.sqlToQuery(distanceKmSql(7.88, 98.39));
    expect(q.sql).toContain("ROUND((ST_Distance(");
    expect(q.sql).toContain("/ 1000.0)::numeric, 2)");
  });

  test("near-point WHERE always restricts to approved places", () => {
    const where = nearPointWhere({ lat: 13.75, lng: 100.5, radiusKm: 5, category: "restaurant" })!;
    const q = dialect.sqlToQuery(where);
    expect(q.sql).toContain('"places"."status" = $1');
    expect(q.params).toContain("approved");
    expect(q.params).toContain("restaurant");
  });
});

describe("scoring formulas", () => {
  test("popularity grows with likes and inclusions", () => {
    expect(placePopularity(0, 0, 0)).toBe(0);
    expect(placePopularity(2, 1, 0)).toBe(11);
    expect(placePopularity(1, 0, 100)).toBeGreaterThan(placePopularity(1, 0, 0));
  });

  test("trending decays with age", () => {
    expect(tripTrending(5, 2, 50, 1)).toBeGreaterThan(tripTrending(5, 2, 50, 30));
  });
});
