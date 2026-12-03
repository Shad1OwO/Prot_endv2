/**
 * Checks that every seed place lies inside its stated province polygon.
 *   bun run scripts/verify-seed-geo.ts <path-to-geoBoundaries-THA-ADM1.geojson>
 * (Same source file used by packages/shared/scripts/build-thailand-map.ts.)
 */
import { readFileSync } from "node:fs";
import { geoArea, geoContains } from "d3-geo";
import type { Feature, MultiPolygon, Polygon, Position } from "geojson";
import { PROVINCE_BY_SLUG, PROVINCES } from "@tourism/shared";
import { SEED_PLACES } from "../src/seed/places-data";

type F = Feature<Polygon | MultiPolygon, { shapeISO: string }>;

const path = process.argv[2];
if (!path) throw new Error("usage: verify-seed-geo.ts <geojson>");
const fc = JSON.parse(readFileSync(path, "utf8")) as { features: F[] };

function rewind(f: F): F {
  if (geoArea(f) <= 2 * Math.PI) return f;
  const rev = (rings: Position[][]) => rings.map((r) => [...r].reverse());
  const g = f.geometry;
  return {
    ...f,
    geometry: g.type === "Polygon" ? { type: "Polygon", coordinates: rev(g.coordinates) } : { type: "MultiPolygon", coordinates: g.coordinates.map(rev) },
  };
}
const byIso = new Map(fc.features.map((f) => [f.properties.shapeISO, rewind(f)]));

let bad = 0;
for (const p of SEED_PLACES) {
  const prov = PROVINCE_BY_SLUG.get(p.provinceSlug);
  if (!prov) {
    console.log(`UNKNOWN PROVINCE ${p.slug}: ${p.provinceSlug}`);
    bad++;
    continue;
  }
  if (!geoContains(byIso.get(prov.isoCode)!, [p.lng, p.lat])) {
    const actual = PROVINCES.find((q) => geoContains(byIso.get(q.isoCode)!, [p.lng, p.lat]));
    if (!actual) {
      // Small islands/sandbars are not in the boundary file. Accept when the nearest land
      // (sampled on rings up to ~10 km) belongs to the stated province and no other.
      const hits = new Set<string>();
      for (let r = 0.01; r <= 0.09 && hits.size === 0; r += 0.01) {
        for (let a = 0; a < 360; a += 15) {
          const lng = p.lng + r * Math.cos((a * Math.PI) / 180);
          const lat = p.lat + r * Math.sin((a * Math.PI) / 180);
          const q = PROVINCES.find((pp) => geoContains(byIso.get(pp.isoCode)!, [lng, lat]));
          if (q) hits.add(q.slug);
        }
      }
      if (hits.size === 1 && hits.has(p.provinceSlug)) continue;
      console.log(`OFFSHORE ${p.slug} (${p.lat}, ${p.lng}) stated=${p.provinceSlug} nearest=${[...hits].join("/") || "none within 10km"}`);
      bad++;
      continue;
    }
    console.log(`OUTSIDE ${p.slug} (${p.lat}, ${p.lng}) stated=${p.provinceSlug} actual=${actual?.slug ?? "sea/none"}`);
    bad++;
  }
}
const covered = new Set(SEED_PLACES.filter((p) => p.status !== "pending").map((p) => p.provinceSlug));
const missing = PROVINCES.filter((p) => !covered.has(p.slug)).map((p) => p.slug);
console.log(`${SEED_PLACES.length} places, ${bad} problems, provinces without places: ${missing.join(", ") || "none"}`);
process.exit(bad || missing.length ? 1 : 0);
