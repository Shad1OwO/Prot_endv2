"use client";
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import {
  PROVINCES,
  REGIONS,
  REGION_BY_CODE,
  provincesInRegion,
  type ProvinceMeta,
  type RegionCode,
  type RegionNodeDTO,
} from "@tourism/shared";
import { PROVINCE_SHAPES, REGION_SHAPES, THAILAND_MAP_VIEWBOX, type ViewBoxTuple } from "@tourism/shared/map";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/format";
import { ProvinceCombobox } from "./ProvinceCombobox";

interface Tooltip {
  province: ProvinceMeta;
  x: number;
  y: number;
}

const vb = (box: ViewBoxTuple) => box.join(" ");

/**
 * Interactive Thailand map. Country view → click a province to zoom into its region
 * (the SVG viewBox animates with Framer Motion); region view → click a province to open
 * its hub. Paths come from the generated geoBoundaries file, never hand-drawn.
 * On small screens region pills + a province combobox provide the same navigation.
 */
export function ThailandInteractiveMap({
  regions,
  className,
}: {
  /** Geography tree from the API, used for place counts. The map renders without it. */
  regions?: RegionNodeDTO[];
  className?: string;
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const [region, setRegion] = useState<RegionCode | null>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);

  const counts = useMemo(() => {
    const byProvince = new Map<string, number>();
    const byRegion = new Map<RegionCode, number>();
    for (const r of regions ?? []) {
      byRegion.set(r.code, r.placeCount);
      for (const p of r.provinces) byProvince.set(p.slug, p.placeCount);
    }
    return { byProvince, byRegion, loaded: Boolean(regions) };
  }, [regions]);

  const viewBox = region ? REGION_SHAPES[region].viewBox : THAILAND_MAP_VIEWBOX;
  const labelSize = viewBox[2] / 34;

  function openProvince(slug: string) {
    router.push(`/provinces/${slug}`);
  }

  function onProvinceClick(p: ProvinceMeta) {
    setTooltip(null);
    if (region === p.regionCode) openProvince(p.slug);
    else setRegion(p.regionCode);
  }

  function onPointerMove(event: ReactPointerEvent<SVGPathElement>, p: ProvinceMeta) {
    if (event.pointerType === "touch") return;
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    setTooltip({ province: p, x: event.clientX - box.left, y: event.clientY - box.top });
  }

  const tooltipCount = tooltip ? counts.byProvince.get(tooltip.province.slug) : undefined;
  const activeRegion = region ? REGION_BY_CODE[region] : null;

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]", className)}>
      <div className="relative min-w-0 rounded-panel border border-line bg-surface">
        <div ref={containerRef} className="relative h-[30rem] sm:h-[36rem] lg:h-[40rem]" onPointerLeave={() => setTooltip(null)}>
          <motion.svg
            viewBox={vb(THAILAND_MAP_VIEWBOX)}
            animate={{ viewBox: vb(viewBox) }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            preserveAspectRatio="xMidYMid meet"
            className="size-full touch-manipulation"
            role="group"
            aria-label={activeRegion ? `แผนที่${activeRegion.nameTh}` : "แผนที่ประเทศไทยแบ่งตาม 6 ภูมิภาค"}
          >
            {PROVINCES.map((p) => {
              const shape = PROVINCE_SHAPES[p.isoCode];
              if (!shape) return null;
              const inFocus = region === null || region === p.regionCode;
              const hovered = tooltip?.province.slug === p.slug;
              const color = REGION_BY_CODE[p.regionCode].colorHex;
              const focusable = region !== null && region === p.regionCode;
              return (
                <path
                  key={p.isoCode}
                  id={p.svgPathId}
                  d={shape.d}
                  fill={inFocus ? color : "#D6E0DA"}
                  fillOpacity={hovered ? 0.95 : inFocus ? (region ? 0.55 : 0.42) : 0.5}
                  stroke={hovered ? "#13261E" : "#FFFFFF"}
                  strokeWidth={hovered ? 1.6 : 0.8}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  className="cursor-pointer outline-none transition-[fill-opacity] duration-150 focus-visible:[fill-opacity:0.95]"
                  role={focusable ? "link" : undefined}
                  tabIndex={focusable ? 0 : -1}
                  aria-label={focusable ? `${p.nameTh} ดูสถานที่และทริป` : undefined}
                  aria-hidden={focusable ? undefined : true}
                  onClick={() => onProvinceClick(p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openProvince(p.slug);
                    }
                  }}
                  onPointerMove={(e) => onPointerMove(e, p)}
                />
              );
            })}
            {region === null
              ? REGIONS.map((r) => {
                  const [cx, cy] = REGION_SHAPES[r.code].centroid;
                  return (
                    <text
                      key={r.code}
                      x={cx}
                      y={cy}
                      textAnchor="middle"
                      className="pointer-events-none select-none font-display font-semibold"
                      fontSize={22}
                      fill="#13261E"
                      stroke="#FFFFFF"
                      strokeWidth={4}
                      paintOrder="stroke"
                      aria-hidden
                    >
                      {r.shortNameTh}
                    </text>
                  );
                })
              : provincesInRegion(region).map((p) => {
                  const shape = PROVINCE_SHAPES[p.isoCode];
                  if (!shape) return null;
                  return (
                    <text
                      key={p.slug}
                      x={shape.centroid[0]}
                      y={shape.centroid[1]}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="pointer-events-none select-none"
                      fontSize={labelSize}
                      fill="#13261E"
                      stroke="#FFFFFF"
                      strokeWidth={labelSize / 4}
                      paintOrder="stroke"
                      aria-hidden
                    >
                      {p.nameTh}
                    </text>
                  );
                })}
          </motion.svg>

          {tooltip ? (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-xl border border-line bg-surface px-3 py-2 shadow-lift"
              style={{ left: tooltip.x, top: tooltip.y }}
            >
              <p className="font-display font-semibold leading-tight">{tooltip.province.nameTh}</p>
              <p className="text-xs text-muted">
                {REGION_BY_CODE[tooltip.province.regionCode].nameTh}
                {tooltipCount !== undefined ? ` — ${formatCount(tooltipCount)} สถานที่` : ""}
              </p>
              <p className="mt-0.5 text-xs font-medium text-ink-soft">
                {region === tooltip.province.regionCode ? "คลิกเพื่อดูจังหวัดนี้" : "คลิกเพื่อซูมภูมิภาค"}
              </p>
            </div>
          ) : null}

          {region ? (
            <button
              type="button"
              onClick={() => {
                setRegion(null);
                setTooltip(null);
              }}
              className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3.5 py-2 text-sm font-medium shadow-lift hover:bg-mist"
            >
              <ArrowLeft aria-hidden className="size-4" />
              ย้อนกลับดูทั้งประเทศ
            </button>
          ) : null}
        </div>

        <div className="border-t border-line p-3 lg:hidden">
          <div role="group" aria-label="เลือกภูมิภาค" className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <RegionPill active={region === null} color="#13261E" onClick={() => setRegion(null)}>
              ทั้งประเทศ
            </RegionPill>
            {REGIONS.map((r) => (
              <RegionPill key={r.code} active={region === r.code} color={r.colorHex} onClick={() => setRegion(r.code)}>
                {r.shortNameTh}
              </RegionPill>
            ))}
          </div>
          <ProvinceCombobox
            className="mt-3"
            label="หรือเลือกจังหวัดโดยตรง"
            value={null}
            region={region}
            onChange={openProvince}
          />
        </div>
      </div>

      <aside className="hidden flex-col rounded-panel border border-line bg-surface p-5 lg:flex" aria-live="polite">
        {activeRegion && region ? (
          <>
            <p className="flex items-center gap-2 text-sm text-muted">
              <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: activeRegion.colorHex }} />
              {counts.loaded ? `${formatCount(counts.byRegion.get(region) ?? 0)} สถานที่` : `${activeRegion.provinceCount} จังหวัด`}
            </p>
            <h3 className="mt-1 text-2xl font-semibold">{activeRegion.nameTh}</h3>
            <p className="mt-1 text-sm text-muted">{activeRegion.taglineTh}</p>
            <ul className="mt-4 flex-1 space-y-0.5 overflow-y-auto pr-1">
              {provincesInRegion(region).map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/provinces/${p.slug}`}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-mist"
                  >
                    {p.nameTh}
                    {counts.loaded ? <span className="tabular text-xs text-muted">{formatCount(counts.byProvince.get(p.slug) ?? 0)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h3 className="text-xl font-semibold">เลือกภูมิภาคที่อยากไป</h3>
            <p className="mt-1 text-sm text-muted">คลิกที่แผนที่หรือเลือกจากรายการเพื่อซูมเข้าไปดูจังหวัด</p>
            <ul className="mt-4 space-y-1.5">
              {REGIONS.map((r) => (
                <li key={r.code}>
                  <button
                    type="button"
                    onClick={() => setRegion(r.code)}
                    className="flex w-full items-start gap-3 rounded-xl border border-transparent px-2 py-2 text-left hover:border-line hover:bg-mist"
                  >
                    <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-full" style={{ backgroundColor: r.colorHex }} />
                    <span className="min-w-0">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{r.nameTh}</span>
                        <span className="tabular text-xs text-muted">
                          {counts.loaded ? `${formatCount(counts.byRegion.get(r.code) ?? 0)} ที่` : `${r.provinceCount} จ.`}
                        </span>
                      </span>
                      <span className="line-clamp-1 text-xs text-muted">{r.taglineTh}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}

function RegionPill({
  active,
  color,
  onClick,
  children,
}: {
  active: boolean;
  color: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium",
        active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-soft",
      )}
    >
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: active ? "#FFFFFF" : color }} />
      {children}
    </button>
  );
}
