import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PROVINCE_BY_SLUG, REGIONS, isRegionCode, provincesInRegion, type RegionCode } from "@tourism/shared";
import { TripGrid } from "@/components/trips/TripCard";
import { CardGridSkeleton, EmptyState, ErrorPanel } from "@/components/ui/Feedback";
import { serverApi } from "@/lib/api.server";
import { formatCount } from "@/lib/format";

export const metadata: Metadata = {
  title: "ทริปจากชุมชน",
  description: "ทริปจริงพร้อมงบประมาณที่ใช้จริง แยกค่าที่พัก อาหาร เดินทาง และกิจกรรม คัดลอกไปปรับเป็นแผนของคุณได้",
};

type Search = Record<string, string | string[] | undefined>;
type Sort = "trending" | "newest" | "budget_asc";

const SORTS: { value: Sort; label: string }[] = [
  { value: "trending", label: "มาแรง" },
  { value: "newest", label: "ล่าสุด" },
  { value: "budget_asc", label: "งบน้อยไปมาก" },
];
const BUDGET_CAPS = [3000, 5000, 10000, 20000];
const PAGE_SIZE = 18;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseFilters(sp: Search) {
  const province = one(sp.province);
  const region = one(sp.region);
  const days = Number(one(sp.days));
  const maxBudget = Number(one(sp.maxBudget));
  const sort = one(sp.sort);
  const page = Number(one(sp.page));
  return {
    provinceSlug: province && PROVINCE_BY_SLUG.has(province) ? province : undefined,
    region: isRegionCode(region) ? region : undefined,
    daysCount: Number.isInteger(days) && days >= 1 && days <= 30 ? days : undefined,
    maxBudget: Number.isInteger(maxBudget) && maxBudget > 0 ? maxBudget : undefined,
    sort: SORTS.some((s) => s.value === sort) ? (sort as Sort) : "trending",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

type Filters = ReturnType<typeof parseFilters>;

function hrefWith(filters: Filters, patch: Partial<Filters>): string {
  const next = { ...filters, ...patch };
  const qs = new URLSearchParams();
  if (next.provinceSlug) qs.set("province", next.provinceSlug);
  if (next.region) qs.set("region", next.region);
  if (next.daysCount) qs.set("days", String(next.daysCount));
  if (next.maxBudget) qs.set("maxBudget", String(next.maxBudget));
  if (next.sort !== "trending") qs.set("sort", next.sort);
  if (next.page > 1) qs.set("page", String(next.page));
  const s = qs.toString();
  return s ? `/trips?${s}` : "/trips";
}

function FilterForm({ filters }: { filters: Filters }) {
  const select = "h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm";
  return (
    <form action="/trips" className="grid grid-cols-2 gap-3 rounded-panel border border-line bg-surface p-4 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
      <label className="col-span-2 block text-sm sm:col-span-1 lg:col-span-2">
        <span className="mb-1 block text-xs text-muted">จังหวัด</span>
        <select name="province" defaultValue={filters.provinceSlug ?? ""} className={select}>
          <option value="">ทุกจังหวัด</option>
          {REGIONS.map((r) => (
            <optgroup key={r.code} label={r.nameTh}>
              {provincesInRegion(r.code).map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.nameTh}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-muted">ภูมิภาค</span>
        <select name="region" defaultValue={filters.region ?? ""} className={select}>
          <option value="">ทุกภาค</option>
          {REGIONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.nameTh}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-muted">จำนวนวัน</span>
        <select name="days" defaultValue={filters.daysCount ? String(filters.daysCount) : ""} className={select}>
          <option value="">กี่วันก็ได้</option>
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <option key={d} value={d}>
              {d} วัน
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-muted">งบไม่เกิน</span>
        <select name="maxBudget" defaultValue={filters.maxBudget ? String(filters.maxBudget) : ""} className={select}>
          <option value="">ไม่จำกัด</option>
          {BUDGET_CAPS.map((b) => (
            <option key={b} value={b}>
              ฿{formatCount(b)}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <input type="hidden" name="sort" value={filters.sort} />
        <button type="submit" className="h-10 flex-1 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-ink-soft">
          กรอง
        </button>
        <Link href="/trips" className="flex h-10 items-center rounded-xl border border-line px-3 text-sm hover:bg-mist">
          ล้าง
        </Link>
      </div>
    </form>
  );
}

async function TripFeed({ searchParams }: { searchParams: Promise<Search> }) {
  const filters = parseFilters(await searchParams);
  const api = await serverApi();
  const region: RegionCode | undefined = filters.region;
  const { data, error } = await api.api.v1.trips.get({
    query: {
      provinceSlug: filters.provinceSlug,
      region,
      daysCount: filters.daysCount,
      maxBudget: filters.maxBudget,
      sort: filters.sort,
      page: filters.page,
      limit: PAGE_SIZE,
    },
  });

  return (
    <>
      <FilterForm filters={filters} />
      <div className="mb-5 mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{data ? `${formatCount(data.total)} ทริป` : ""}</p>
        <nav aria-label="เรียงลำดับ" className="flex rounded-full border border-line bg-surface p-1">
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={hrefWith(filters, { sort: s.value, page: 1 })}
              aria-current={filters.sort === s.value ? "true" : undefined}
              className={`rounded-full px-3 py-1 text-sm ${filters.sort === s.value ? "bg-ink text-white" : "text-ink-soft hover:bg-mist"}`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      </div>
      {error || !data ? (
        <ErrorPanel message="โหลดทริปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" />
      ) : data.items.length === 0 ? (
        <EmptyState title="ยังไม่มีทริปที่ตรงกับตัวกรอง">ลองขยายงบ เปลี่ยนจำนวนวัน หรือเลือกภูมิภาคอื่น</EmptyState>
      ) : (
        <>
          <TripGrid trips={data.items} />
          <nav aria-label="หน้า" className="mt-8 flex items-center justify-center gap-3 text-sm">
            {filters.page > 1 ? (
              <Link href={hrefWith(filters, { page: filters.page - 1 })} className="rounded-full border border-line bg-surface px-4 py-2 hover:border-ink/30">
                ก่อนหน้า
              </Link>
            ) : null}
            <span className="tabular text-muted">
              หน้า {filters.page} / {Math.max(1, Math.ceil(data.total / PAGE_SIZE))}
            </span>
            {data.hasMore ? (
              <Link href={hrefWith(filters, { page: filters.page + 1 })} className="rounded-full border border-line bg-surface px-4 py-2 hover:border-ink/30">
                ถัดไป
              </Link>
            ) : null}
          </nav>
        </>
      )}
    </>
  );
}

export default function TripsPage({ searchParams }: PageProps<"/trips">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8">
      <h1 className="text-3xl font-bold sm:text-4xl">ทริปจากชุมชน</h1>
      <p className="mb-6 mt-2 max-w-2xl text-muted">ทุกทริปมีงบที่ใช้จริงแยกเป็นหมวด เลือกทริปที่ใกล้เคียงกับสไตล์คุณ แล้วกดคัดลอกไปปรับต่อ</p>
      <Suspense fallback={<CardGridSkeleton />}>
        <TripFeed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
