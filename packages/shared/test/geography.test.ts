import { describe, expect, test } from "bun:test";
import {
  CATEGORIES,
  PLACE_CATEGORIES,
  PROVINCES,
  REGIONS,
  REGION_CODES,
  analyzeSearchQuery,
  aiPlanRequestSchema,
  placesQuerySchema,
  tripPublishBodySchema,
  isInsideThailandBounds,
} from "../src";
import { PROVINCE_SHAPES, REGION_SHAPES } from "../src/constants/thailand-map-paths";

describe("Thailand geography constants", () => {
  test("exactly 77 provinces with unique ISO codes, slugs and svg ids", () => {
    expect(PROVINCES).toHaveLength(77);
    expect(new Set(PROVINCES.map((p) => p.isoCode)).size).toBe(77);
    expect(new Set(PROVINCES.map((p) => p.slug)).size).toBe(77);
    expect(new Set(PROVINCES.map((p) => p.svgPathId)).size).toBe(77);
    expect(new Set(PROVINCES.map((p) => p.nameTh)).size).toBe(77);
    for (const p of PROVINCES) expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test("6 regions, and each province maps to a valid region with the declared counts", () => {
    expect(REGIONS).toHaveLength(6);
    expect(REGIONS.map((r) => r.code).sort()).toEqual([...REGION_CODES].sort());
    for (const region of REGIONS) {
      const count = PROVINCES.filter((p) => p.regionCode === region.code).length;
      expect({ region: region.code, count }).toEqual({ region: region.code, count: region.provinceCount });
    }
    expect(REGIONS.reduce((s, r) => s + r.provinceCount, 0)).toBe(77);
  });

  test("every province seat is in Thailand and inside its own polygon's bounds", () => {
    for (const p of PROVINCES) {
      expect(isInsideThailandBounds(p.centerLat, p.centerLng)).toBe(true);
      const shape = PROVINCE_SHAPES[p.isoCode];
      expect(shape).toBeDefined();
      const [w, s, e, n] = shape!.geoBounds;
      expect(p.centerLng >= w && p.centerLng <= e && p.centerLat >= s && p.centerLat <= n).toBe(true);
    }
  });

  test("generated map has a shape for every region", () => {
    for (const code of REGION_CODES) {
      expect(REGION_SHAPES[code].d.length).toBeGreaterThan(100);
      expect(REGION_SHAPES[code].viewBox[2]).toBeGreaterThan(0);
    }
    expect(Object.keys(PROVINCE_SHAPES)).toHaveLength(77);
  });

  test("7 categories with Thai labels", () => {
    expect(PLACE_CATEGORIES).toHaveLength(7);
    for (const c of CATEGORIES) expect(c.labelTh.length).toBeGreaterThan(0);
  });
});

describe("search query analysis", () => {
  test("single Thai keyword maps to a category", () => {
    const a = analyzeSearchQuery("ชายหาด");
    expect(a.categories).toEqual(["beach"]);
    expect(a.freeText).toBe("");
  });

  test("category + province without spaces", () => {
    const a = analyzeSearchQuery("คาเฟ่เชียงใหม่");
    expect(a.categories).toEqual(["cafe"]);
    expect(a.provinces.map((p) => p.slug)).toEqual(["chiang-mai"]);
  });

  test("longest synonym wins (ทะเลหมอก is nature, not beach)", () => {
    expect(analyzeSearchQuery("ทะเลหมอก").categories).toEqual(["nature"]);
  });

  test("province alias + food synonym", () => {
    const a = analyzeSearchQuery("ร้านอาหาร โคราช");
    expect(a.categories).toContain("restaurant");
    expect(a.provinces[0]?.slug).toBe("nakhon-ratchasima");
  });

  test("free text survives", () => {
    expect(analyzeSearchQuery("Doi Suthep").freeText).toBe("doi suthep");
  });
});

describe("request schemas", () => {
  test("near-me requires lat and lng together and a supported radius", () => {
    expect(placesQuerySchema.safeParse({ lat: "13.75" }).success).toBe(false);
    expect(placesQuerySchema.safeParse({ lat: "13.75", lng: "100.5", radiusKm: "7" }).success).toBe(false);
    const ok = placesQuerySchema.parse({ category: "restaurant", lat: "13.75", lng: "100.5", radiusKm: "10" });
    expect(ok.radiusKm).toBe(10);
    expect(ok.page).toBe(1);
  });

  test("publish requires accommodation for overnight trips and a consistent budget", () => {
    const base = {
      title: "เชียงใหม่ 3 วัน 2 คืน",
      daysCount: 3,
      nightsCount: 2,
      accommodationName: "บ้านพักแม่กำปอง",
      totalBudget: 5000,
      budgetBreakdown: { food: 1500, stay: 2000, transport: 1000, activities: 300, other: 200 },
      summaryReview: "ทริปนี้สนุกมาก อากาศเย็นสบาย กาแฟอร่อย คนท้องถิ่นใจดีมาก",
    };
    expect(tripPublishBodySchema.safeParse(base).success).toBe(true);
    expect(tripPublishBodySchema.safeParse({ ...base, accommodationName: "" }).success).toBe(false);
    expect(tripPublishBodySchema.safeParse({ ...base, totalBudget: 9000 }).success).toBe(false);
    expect(
      tripPublishBodySchema.safeParse({ ...base, nightsCount: 0, daysCount: 1, accommodationName: null }).success,
    ).toBe(true);
  });

  test("AI plan request bounds", () => {
    expect(
      aiPlanRequestSchema.safeParse({ provinceSlug: "krabi", daysCount: 3, nightsCount: 4, styles: ["beach"] }).success,
    ).toBe(false);
    const ok = aiPlanRequestSchema.parse({ provinceSlug: "krabi", daysCount: 3, nightsCount: 2, styles: ["beach"] });
    expect(ok.budgetTier).toBe("standard");
    expect(ok.groupSize).toBe(2);
  });
});
