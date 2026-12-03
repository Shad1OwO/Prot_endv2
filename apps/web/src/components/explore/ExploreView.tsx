"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import {
  CATEGORIES,
  PROVINCE_BY_SLUG,
  isPlaceCategory,
  type Paginated,
  type PlaceCardDTO,
  type PlaceCategory,
} from "@tourism/shared";
import { PlaceGrid } from "@/components/places/PlaceCard";
import { CardGridSkeleton, EmptyState, ErrorPanel } from "@/components/ui/Feedback";
import { browserApi, errorMessage } from "@/lib/api.client";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/format";
import { LocationScopeBar, type Scope } from "./LocationScopeBar";

type Sort = "popular" | "distance" | "newest";
const PAGE_SIZE = 24;

function initialScope(province: string | null): Scope {
  return province && PROVINCE_BY_SLUG.has(province) ? { kind: "province", slug: province } : { kind: "all" };
}

function scopeKey(scope: Scope): string {
  if (scope.kind === "near") return `near:${scope.lat.toFixed(4)},${scope.lng.toFixed(4)}:${scope.radiusKm}`;
  return scope.kind === "province" ? `province:${scope.slug}` : "all";
}

interface Results {
  key: string;
  page: Paginated<PlaceCardDTO> | null;
  items: PlaceCardDTO[];
  error: string | null;
}

export function ExploreView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const rawCategory = params.get("category");
  const category: PlaceCategory | null = isPlaceCategory(rawCategory) ? rawCategory : null;
  const [scope, setScope] = useState<Scope>(() => initialScope(params.get("province")));
  const [sortChoice, setSortChoice] = useState<Sort>("popular");
  const [pageNumber, setPageNumber] = useState(1);
  const [results, setResults] = useState<Results>({ key: "", page: null, items: [], error: null });

  const sort: Sort = sortChoice === "distance" && scope.kind !== "near" ? "popular" : sortChoice;
  const key = `${scopeKey(scope)}|${category ?? "any"}|${sort}`;
  const loading = results.key !== `${key}#${pageNumber}`;

  // Keep shareable state (category, province) in the URL; GPS coordinates stay in memory only.
  function syncUrl(nextCategory: PlaceCategory | null, nextScope: Scope) {
    const next = new URLSearchParams();
    if (nextCategory) next.set("category", nextCategory);
    if (nextScope.kind === "province") next.set("province", nextScope.slug);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function changeScope(next: Scope) {
    setScope(next);
    setPageNumber(1);
    if (next.kind === "near" && sortChoice === "popular") setSortChoice("distance");
    syncUrl(category, next);
  }

  function changeCategory(next: PlaceCategory | null) {
    setPageNumber(1);
    syncUrl(next, scope);
  }

  useEffect(() => {
    const controller = new AbortController();
    const query = {
      category: category ?? undefined,
      provinceSlug: scope.kind === "province" ? scope.slug : undefined,
      lat: scope.kind === "near" ? scope.lat : undefined,
      lng: scope.kind === "near" ? scope.lng : undefined,
      radiusKm: scope.kind === "near" ? scope.radiusKm : undefined,
      sort,
      page: pageNumber,
      limit: PAGE_SIZE,
    };
    browserApi.api.v1.places.get({ query, fetch: { signal: controller.signal } }).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      setResults((prev) => {
        if (error || !data) return { key: `${key}#${pageNumber}`, page: null, items: pageNumber === 1 ? [] : prev.items, error: errorMessage(error, "โหลดสถานที่ไม่สำเร็จ กรุณาลองใหม่") };
        const items = pageNumber === 1 ? data.items : [...prev.items, ...data.items.filter((i) => !prev.items.some((p) => p.id === i.id))];
        return { key: `${key}#${pageNumber}`, page: data, items, error: null };
      });
    });
    return () => controller.abort();
  }, [key, pageNumber, category, scope, sort]);

  const province = scope.kind === "province" ? PROVINCE_BY_SLUG.get(scope.slug) : undefined;
  const firstLoad = loading && pageNumber === 1;

  return (
    <>
      <LocationScopeBar scope={scope} onScopeChange={changeScope}>
        <div role="group" aria-label="หมวดหมู่" className="scrollbar-none -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          <CategoryFilter active={category === null} onClick={() => changeCategory(null)}>
            ทั้งหมด
          </CategoryFilter>
          {CATEGORIES.map((c) => {
            return (
              <CategoryFilter key={c.code} active={category === c.code} onClick={() => changeCategory(c.code)}>
                <CategoryIcon category={c.code} aria-hidden className="size-4" style={{ color: category === c.code ? undefined : c.colorHex }} />
                {c.labelTh}
              </CategoryFilter>
            );
          })}
        </div>
      </LocationScopeBar>

      <div className="mx-auto max-w-6xl px-4 pt-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted" aria-live="polite">
            {firstLoad ? "กำลังโหลด..." : results.page ? `พบ ${formatCount(results.page.total)} สถานที่` : ""}
            {province ? (
              <Link href={`/provinces/${province.slug}`} className="ml-3 font-medium text-ink underline underline-offset-4">
                ภาพรวมจังหวัด{province.nameTh}
              </Link>
            ) : null}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">เรียงตาม</span>
            <select
              value={sort}
              onChange={(e) => {
                setSortChoice(e.target.value as Sort);
                setPageNumber(1);
              }}
              className="h-9 rounded-full border border-line bg-surface px-3 text-sm"
            >
              <option value="popular">ยอดนิยม</option>
              {scope.kind === "near" ? <option value="distance">ใกล้ที่สุด</option> : null}
              <option value="newest">เพิ่มล่าสุด</option>
            </select>
          </label>
        </div>

        {results.error ? <ErrorPanel message={results.error} className="mb-5" /> : null}

        {firstLoad ? (
          <CardGridSkeleton />
        ) : results.items.length === 0 && !results.error ? (
          <EmptyState title="ไม่พบสถานที่ในขอบเขตนี้">
            {scope.kind === "near" ? "ลองขยายรัศมีการค้นหา หรือเลือกหมวดหมู่อื่น" : "ลองเปลี่ยนหมวดหมู่หรือจังหวัด"}
          </EmptyState>
        ) : (
          <PlaceGrid places={results.items} priorityCount={3} />
        )}

        {results.page?.hasMore ? (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              disabled={loading}
              onClick={() => setPageNumber((p) => p + 1)}
              className="flex items-center gap-2 rounded-full border border-ink px-6 py-2.5 font-medium hover:bg-surface disabled:opacity-60"
            >
              {loading ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
              โหลดเพิ่มเติม
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function CategoryFilter({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium",
        active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-soft hover:border-ink/30",
      )}
    >
      {children}
    </button>
  );
}
