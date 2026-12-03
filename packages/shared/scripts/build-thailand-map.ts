/**
 * Deterministic build-time generator for the interactive Thailand map.
 *
 *   bun run scripts/build-thailand-map.ts [path/to/local.geojson]
 *
 * Source: geoBoundaries gbOpen THA ADM1 (77 provinces, ISO 3166-2:TH codes),
 * derived from OpenStreetMap — ODbL 1.0. Pinned snapshot URL below.
 *
 * Pipeline: GeoJSON -> TopoJSON (shared arcs) -> topology-preserving simplification
 * -> d3 geoMercator().fitSize([800, 1400]) -> SVG path strings, centroids, bboxes.
 * Region outlines are topological merges of their provinces, so borders line up.
 * Output: src/constants/thailand-map-paths.ts (committed; runtime needs no network).
 */
import { writeFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { geoArea, geoBounds, geoContains, geoMercator, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import { topology } from "topojson-server";
import { feature, merge } from "topojson-client";
import { presimplify, quantile, simplify } from "topojson-simplify";
import type { GeometryCollection, Topology } from "topojson-specification";
import { PROVINCES } from "../src/constants/provinces";
import { REGIONS } from "../src/constants/regions";

const SOURCE_URL =
  "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/THA/ADM1/geoBoundaries-THA-ADM1_simplified.geojson";
const WIDTH = 800;
const HEIGHT = 1400;
/** Fraction of arc vertices kept by the simplifier (higher = more detail, bigger file). */
const KEEP_QUANTILE = 0.2;
/** Islands smaller than this many px² are dropped (the main landmass of each province is always kept). */
const MIN_PART_AREA_PX = 6;

type ProvGeom = Polygon | MultiPolygon;
type ProvFeature = Feature<ProvGeom, { shapeISO: string; shapeName: string }>;

const here = dirname(fileURLToPath(import.meta.url));
const outFile = join(here, "..", "src", "constants", "thailand-map-paths.ts");

async function loadSource(): Promise<FeatureCollection<ProvGeom, { shapeISO: string; shapeName: string }>> {
  const localPath = process.argv[2];
  if (localPath) {
    console.log(`Reading local GeoJSON: ${localPath}`);
    return JSON.parse(await readFile(localPath, "utf8"));
  }
  console.log(`Fetching ${SOURCE_URL}`);
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  return (await res.json()) as FeatureCollection<ProvGeom, { shapeISO: string; shapeName: string }>;
}

/** d3-geo expects clockwise exterior rings; RFC 7946 GeoJSON is counter-clockwise. */
function rewind(f: ProvFeature): ProvFeature {
  if (geoArea(f) <= 2 * Math.PI) return f;
  const rev = (rings: Position[][]) => rings.map((r) => [...r].reverse());
  const g = f.geometry;
  const geometry: ProvGeom =
    g.type === "Polygon"
      ? { type: "Polygon", coordinates: rev(g.coordinates) }
      : { type: "MultiPolygon", coordinates: g.coordinates.map(rev) };
  return { ...f, geometry };
}

function round(n: number, digits = 1): number {
  const m = 10 ** digits;
  return Math.round(n * m) / m;
}

async function main() {
  const source = await loadSource();
  if (source.features.length !== 77) {
    throw new Error(`Expected 77 provinces, got ${source.features.length}`);
  }

  const knownIso = new Set(PROVINCES.map((p) => p.isoCode));
  const features = source.features.map((f) => rewind(f as ProvFeature));
  for (const f of features) {
    if (!knownIso.has(f.properties.shapeISO as `TH-${number}`)) {
      throw new Error(`Unknown ISO code in source: ${f.properties.shapeISO} (${f.properties.shapeName})`);
    }
  }
  const byIso = new Map(features.map((f) => [f.properties.shapeISO, f]));
  for (const p of PROVINCES) {
    if (!byIso.has(p.isoCode)) throw new Error(`Missing geometry for ${p.isoCode} ${p.nameEn}`);
  }

  // Sanity check: every province seat in provinces.ts must fall inside its own polygon.
  const misplaced: string[] = [];
  for (const p of PROVINCES) {
    const f = byIso.get(p.isoCode)!;
    if (!geoContains(f, [p.centerLng, p.centerLat])) misplaced.push(`${p.isoCode} ${p.nameEn}`);
  }
  if (misplaced.length) {
    console.warn(`WARNING: province centre outside polygon for: ${misplaced.join(", ")}`);
  }

  const topo = topology({ provinces: { type: "FeatureCollection", features } as FeatureCollection }, 1e5) as unknown as Topology<{
    provinces: GeometryCollection<{ shapeISO: string; shapeName: string }>;
  }>;
  const pre = presimplify(topo);
  const simplified = simplify(pre, quantile(pre, KEEP_QUANTILE)) as typeof topo;
  const fc = feature(simplified, simplified.objects.provinces) as unknown as FeatureCollection<
    ProvGeom,
    { shapeISO: string; shapeName: string }
  >;

  const projection = geoMercator().fitSize([WIDTH, HEIGHT], fc);
  const path = geoPath(projection).digits(1);
  const areaPath = geoPath(projection);

  /** Drop tiny islands, keep the largest part no matter what. */
  function pruneParts(geom: ProvGeom): ProvGeom {
    if (geom.type === "Polygon") return geom;
    const parts = geom.coordinates.map((coords) => ({
      coords,
      area: areaPath.area({ type: "Polygon", coordinates: coords }),
    }));
    const largest = Math.max(...parts.map((p) => p.area));
    const kept = parts.filter((p) => p.area >= MIN_PART_AREA_PX || p.area === largest).map((p) => p.coords);
    return kept.length === 1 ? { type: "Polygon", coordinates: kept[0]! } : { type: "MultiPolygon", coordinates: kept };
  }

  function largestPart(geom: ProvGeom): Polygon {
    if (geom.type === "Polygon") return geom;
    let best: Polygon = { type: "Polygon", coordinates: geom.coordinates[0]! };
    let bestArea = -1;
    for (const coords of geom.coordinates) {
      const poly: Polygon = { type: "Polygon", coordinates: coords };
      const a = areaPath.area(poly);
      if (a > bestArea) {
        bestArea = a;
        best = poly;
      }
    }
    return best;
  }

  const provinceShapes: Record<string, unknown> = {};
  for (const f of fc.features) {
    const iso = f.properties.shapeISO;
    const geom = pruneParts(f.geometry);
    const d = path(geom);
    if (!d) throw new Error(`Empty path for ${iso}`);
    const [[x0, y0], [x1, y1]] = path.bounds(geom);
    const [cx, cy] = path.centroid(largestPart(geom));
    const [[w, s], [e, n]] = geoBounds(byIso.get(iso)!);
    provinceShapes[iso] = {
      d,
      centroid: [round(cx), round(cy)],
      bbox: [round(x0), round(y0), round(x1 - x0), round(y1 - y0)],
      geoBounds: [round(w, 4), round(s, 4), round(e, 4), round(n, 4)],
    };
  }

  const regionShapes: Record<string, unknown> = {};
  for (const region of REGIONS) {
    const isoInRegion = new Set(PROVINCES.filter((p) => p.regionCode === region.code).map((p) => p.isoCode));
    const geoms = simplified.objects.provinces.geometries.filter((g) =>
      isoInRegion.has(((g.properties as { shapeISO?: string } | undefined)?.shapeISO ?? "") as `TH-${number}`),
    );
    if (geoms.length !== region.provinceCount) {
      throw new Error(`${region.code}: expected ${region.provinceCount} provinces, found ${geoms.length}`);
    }
    const merged = pruneParts(merge(simplified, geoms as never) as MultiPolygon);
    const d = path(merged);
    if (!d) throw new Error(`Empty region path for ${region.code}`);
    const [[x0, y0], [x1, y1]] = path.bounds(merged);
    const [cx, cy] = path.centroid(largestPart(merged));
    const pad = 24;
    regionShapes[region.code] = {
      d,
      centroid: [round(cx), round(cy)],
      bbox: [round(x0), round(y0), round(x1 - x0), round(y1 - y0)],
      // Zoom target: padded bbox, clamped to the canvas.
      viewBox: [
        round(Math.max(0, x0 - pad)),
        round(Math.max(0, y0 - pad)),
        round(Math.min(WIDTH, x1 + pad) - Math.max(0, x0 - pad)),
        round(Math.min(HEIGHT, y1 + pad) - Math.max(0, y0 - pad)),
      ],
    };
  }

  const banner = `/* eslint-disable */
// AUTO-GENERATED by packages/shared/scripts/build-thailand-map.ts — do not edit by hand.
// Source: geoBoundaries gbOpen THA ADM1 (OpenStreetMap contributors, ODbL 1.0).
// Projection: d3 geoMercator().fitSize([${WIDTH}, ${HEIGHT}]); simplification keep=${KEEP_QUANTILE}.
`;
  const body = `import type { RegionCode } from "./regions";

export type ViewBoxTuple = readonly [x: number, y: number, width: number, height: number];

export interface ProvinceShape {
  /** SVG path data in the ${WIDTH}x${HEIGHT} map space. */
  d: string;
  /** Label anchor (centroid of the largest landmass). */
  centroid: readonly [number, number];
  bbox: ViewBoxTuple;
  /** Geographic bounds [west, south, east, north] in degrees — used to sanity-check coordinates. */
  geoBounds: readonly [number, number, number, number];
}

export interface RegionShape {
  d: string;
  centroid: readonly [number, number];
  bbox: ViewBoxTuple;
  /** Padded bbox to animate the SVG viewBox to when the region is selected. */
  viewBox: ViewBoxTuple;
}

export const THAILAND_MAP_VIEWBOX: ViewBoxTuple = [0, 0, ${WIDTH}, ${HEIGHT}];
export const THAILAND_MAP_ATTRIBUTION = "Boundaries © OpenStreetMap contributors (ODbL) via geoBoundaries";

export const PROVINCE_SHAPES: Readonly<Record<string, ProvinceShape>> = ${JSON.stringify(provinceShapes)};

export const REGION_SHAPES: Readonly<Record<RegionCode, RegionShape>> = ${JSON.stringify(regionShapes)};
`;
  await writeFile(outFile, banner + body, "utf8");
  const size = Buffer.byteLength(banner + body);
  console.log(`Wrote ${outFile} (${(size / 1024).toFixed(1)} KB)`);
  if (size > 180 * 1024) throw new Error("Generated map exceeds the 180 KB budget — lower KEEP_QUANTILE.");
}

await main();
