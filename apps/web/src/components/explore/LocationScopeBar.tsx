// Client-only: rendered by ExploreView (takes callback props).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, LocateFixed, MapPin, TriangleAlert, X } from "lucide-react";
import {
  NEAR_ME_RADII_KM,
  PROVINCE_BY_SLUG,
  QUICK_PICK_PROVINCE_SLUGS,
  isInsideThailandBounds,
  type NearMeRadiusKm,
} from "@tourism/shared";
import { ProvinceCombobox } from "@/components/map/ProvinceCombobox";
import { cn } from "@/lib/cn";

export type Scope =
  | { kind: "all" }
  | { kind: "province"; slug: string }
  | {
      kind: "near";
      lat: number;
      lng: number;
      radiusKm: NearMeRadiusKm;
      origin: { type: "gps" } | { type: "province-center"; slug: string };
    };

type GeoStatus = "idle" | "locating" | "denied" | "outside";

/** Exact options from the spec: fast, coarse, and reuse a fix up to 5 minutes old. */
const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 };

const DENIED_MESSAGE =
  "ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ — กรุณาเลือกจังหวัดที่ต้องการสำรวจ หรือใช้จุดศูนย์กลางจังหวัดแทน";
const OUTSIDE_MESSAGE =
  "ตำแหน่งของคุณอยู่นอกประเทศไทย — กรุณาเลือกจังหวัดที่ต้องการสำรวจ หรือใช้จุดศูนย์กลางจังหวัดแทน";

function scopeLabel(scope: Scope): string {
  if (scope.kind === "all") return "ทั่วประเทศ";
  if (scope.kind === "province") return PROVINCE_BY_SLUG.get(scope.slug)?.nameTh ?? scope.slug;
  if (scope.origin.type === "gps") return `ใกล้ฉัน ภายใน ${scope.radiusKm} กม.`;
  const name = PROVINCE_BY_SLUG.get(scope.origin.slug)?.nameTh ?? scope.origin.slug;
  return `รอบตัวเมือง${name} ภายใน ${scope.radiusKm} กม.`;
}

/**
 * Sticky scope bar for Explore: "ใกล้ฉัน" (browser geolocation) or "เลือกจังหวัด".
 * When geolocation fails the province picker opens automatically, with quick pills
 * and the option to search around the province centre instead.
 */
export function LocationScopeBar({
  scope,
  onScopeChange,
  children,
}: {
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  children?: ReactNode;
}) {
  const [geo, setGeo] = useState<GeoStatus>("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [useCenter, setUseCenter] = useState(false);
  const requestRef = useRef(0);
  const radius: NearMeRadiusKm = scope.kind === "near" ? scope.radiusKm : 25;

  useEffect(() => {
    return () => {
      requestRef.current += 1;
    };
  }, []);

  function fail(status: "denied" | "outside") {
    setGeo(status);
    setPickerOpen(true);
  }

  function locate() {
    setPickerOpen(false);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      fail("denied");
      return;
    }
    const request = ++requestRef.current;
    setGeo("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (request !== requestRef.current) return;
        const { latitude, longitude } = position.coords;
        if (!isInsideThailandBounds(latitude, longitude)) {
          fail("outside");
          return;
        }
        setGeo("idle");
        onScopeChange({ kind: "near", lat: latitude, lng: longitude, radiusKm: radius, origin: { type: "gps" } });
      },
      () => {
        if (request !== requestRef.current) return;
        fail("denied");
      },
      GEO_OPTIONS,
    );
  }

  function pickProvince(slug: string) {
    const province = PROVINCE_BY_SLUG.get(slug);
    if (!province) return;
    requestRef.current += 1;
    setPickerOpen(false);
    setGeo("idle");
    if (useCenter) {
      onScopeChange({
        kind: "near",
        lat: province.centerLat,
        lng: province.centerLng,
        radiusKm: radius,
        origin: { type: "province-center", slug },
      });
    } else {
      onScopeChange({ kind: "province", slug });
    }
  }

  const nearActive = scope.kind === "near" || geo === "locating";
  const provinceActive = !nearActive && (scope.kind === "province" || pickerOpen);
  const currentProvince = scope.kind === "province" ? scope.slug : scope.kind === "near" && scope.origin.type === "province-center" ? scope.origin.slug : null;

  return (
    <div className="sticky top-16 z-30 border-b border-line bg-mist/95 backdrop-blur">
      <div className="mx-auto max-w-6xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="ขอบเขตการค้นหา" className="flex rounded-full border border-line bg-surface p-1">
            <button
              type="button"
              aria-pressed={nearActive}
              onClick={locate}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium",
                nearActive ? "bg-ink text-white" : "text-ink-soft hover:bg-mist",
              )}
            >
              <LocateFixed aria-hidden className="size-4" />
              ใกล้ฉัน
            </button>
            <button
              type="button"
              aria-pressed={provinceActive}
              aria-expanded={pickerOpen}
              aria-controls="province-picker"
              onClick={() => setPickerOpen((v) => !v)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium",
                provinceActive ? "bg-ink text-white" : "text-ink-soft hover:bg-mist",
              )}
            >
              <MapPin aria-hidden className="size-4" />
              เลือกจังหวัด
            </button>
          </div>

          <p className="order-last w-full min-w-0 truncate text-sm text-muted sm:order-none sm:w-auto sm:flex-1" aria-live="polite">
            {geo === "locating" ? (
              <span className="flex items-center gap-1.5 text-ink-soft">
                <LoaderCircle aria-hidden className="size-4 animate-spin" />
                กำลังค้นหาพิกัดของคุณ...
              </span>
            ) : (
              <>
                กำลังแสดง: <span className="font-medium text-ink">{scopeLabel(scope)}</span>
              </>
            )}
          </p>

          {scope.kind !== "all" ? (
            <button
              type="button"
              onClick={() => {
                requestRef.current += 1;
                setGeo("idle");
                onScopeChange({ kind: "all" });
              }}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-sm text-muted hover:bg-mist-deep hover:text-ink"
            >
              <X aria-hidden className="size-3.5" />
              ทั่วประเทศ
            </button>
          ) : null}
        </div>

        {scope.kind === "near" ? (
          <div role="group" aria-label="รัศมีการค้นหา" className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">รัศมี</span>
            {NEAR_ME_RADII_KM.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={scope.radiusKm === r}
                onClick={() => onScopeChange({ ...scope, radiusKm: r })}
                className={cn(
                  "tabular rounded-full border px-3 py-1 text-xs font-medium",
                  scope.radiusKm === r ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-soft",
                )}
              >
                {r} กม.
              </button>
            ))}
          </div>
        ) : null}

        {geo === "denied" || geo === "outside" ? (
          <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-xl border border-marigold/40 bg-marigold-soft px-3.5 py-2.5 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-marigold-deep" />
            <div className="min-w-0 flex-1">
              <p>{geo === "outside" ? OUTSIDE_MESSAGE : DENIED_MESSAGE}</p>
              <label className="mt-1.5 flex items-center gap-2 text-ink-soft">
                <input
                  type="checkbox"
                  checked={useCenter}
                  onChange={(e) => {
                    setUseCenter(e.target.checked);
                    setPickerOpen(true);
                  }}
                  className="size-4 accent-ink"
                />
                ใช้จุดศูนย์กลางจังหวัดแทนตำแหน่งของฉัน
              </label>
            </div>
            <button type="button" onClick={() => setGeo("idle")} className="rounded-full p-1 text-muted hover:bg-surface" aria-label="ปิดข้อความ">
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ) : null}

        {pickerOpen ? (
          <div id="province-picker" className="mt-3 rounded-2xl border border-line bg-surface p-4">
            <ProvinceCombobox
              label={useCenter ? "ค้นหารอบจุดศูนย์กลางของจังหวัด" : "เลือกจังหวัดที่ต้องการสำรวจ"}
              value={currentProvince}
              onChange={pickProvince}
              autoFocus
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">ยอดนิยม</span>
              {QUICK_PICK_PROVINCE_SLUGS.map((slug) => {
                const p = PROVINCE_BY_SLUG.get(slug);
                if (!p) return null;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => pickProvince(slug)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-sm",
                      currentProvince === slug ? "border-ink bg-ink text-white" : "border-line hover:bg-mist",
                    )}
                  >
                    {slug === "bangkok" ? "กรุงเทพฯ" : p.nameTh}
                  </button>
                );
              })}
            </div>
            {geo !== "denied" && geo !== "outside" ? (
              <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
                <input type="checkbox" checked={useCenter} onChange={(e) => setUseCenter(e.target.checked)} className="size-4 accent-ink" />
                ค้นหาสถานที่รอบจุดศูนย์กลางจังหวัด (แทนทั้งจังหวัด)
              </label>
            ) : null}
          </div>
        ) : null}

        {children}
      </div>
    </div>
  );
}
