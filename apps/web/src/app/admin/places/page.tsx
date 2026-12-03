import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES, PLACE_STATUSES, PROVINCE_BY_SLUG, REGIONS, isPlaceCategory, provincesInRegion, type PlaceStatus } from "@tourism/shared";
import { AdminPlaceForm } from "@/components/admin/AdminPlaceForm";
import { AdminPlaceRow } from "@/components/admin/AdminPlaceRow";
import { AdminPager } from "@/components/admin/AdminPager";
import { EmptyState, ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { getProvinceIdMap, serverApi } from "@/lib/api.server";
import { formatCount } from "@/lib/format";

export const metadata: Metadata = { title: "จัดการสถานที่" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const STATUS_TH: Record<PlaceStatus, string> = { approved: "อนุมัติแล้ว", pending: "รอตรวจ", rejected: "ไม่อนุมัติ" };
const PAGE_SIZE = 20;

async function PlacesAdmin({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const status = PLACE_STATUSES.find((s) => s === one(sp.status));
  const category = isPlaceCategory(one(sp.category)) ? one(sp.category) : undefined;
  const provinceRaw = one(sp.province);
  const provinceSlug = provinceRaw && PROVINCE_BY_SLUG.has(provinceRaw) ? provinceRaw : undefined;
  const q = one(sp.q)?.trim().slice(0, 120) || undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const editId = one(sp.edit);
  const creating = one(sp.create) === "1";

  const base = new URLSearchParams();
  if (status) base.set("status", status);
  if (category) base.set("category", category);
  if (provinceSlug) base.set("province", provinceSlug);
  if (q) base.set("q", q);
  if (page > 1) base.set("page", String(page));
  const baseHref = base.size ? `/admin/places?${base}` : "/admin/places";
  const withParam = (k: string, v: string) => {
    const p = new URLSearchParams(base);
    p.set(k, v);
    return `/admin/places?${p}`;
  };

  const api = await serverApi();
  const [{ data, error }, provinceIds] = await Promise.all([
    api.api.v1.admin.places.get({
      query: { status, category: isPlaceCategory(category) ? category : undefined, provinceSlug, q, page, limit: PAGE_SIZE },
    }),
    getProvinceIdMap(),
  ]);
  if (error || !data) return <ErrorPanel message="โหลดรายการสถานที่ไม่สำเร็จ" />;
  const editing = editId ? data.items.find((p) => p.id === editId) ?? null : null;
  const select = "h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm";

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">
          สถานที่ <span className="tabular text-base font-normal text-muted">({formatCount(data.total)})</span>
        </h1>
        <Link href={withParam("create", "1")} scroll={false} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-soft">
          เพิ่มสถานที่
        </Link>
      </div>

      {provinceIds && (creating || editing) ? <AdminPlaceForm key={editing?.id ?? "new"} place={editing} provinceIds={provinceIds} closeHref={baseHref} /> : null}

      <form action="/admin/places" className="mb-6 grid grid-cols-2 gap-3 rounded-panel border border-line bg-surface p-4 md:grid-cols-5 md:items-end">
        <label className="col-span-2 block text-sm md:col-span-1">
          <span className="mb-1 block text-xs text-muted">ค้นหาชื่อ</span>
          <input name="q" defaultValue={q} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">สถานะ</span>
          <select name="status" defaultValue={status ?? ""} className={select}>
            <option value="">ทั้งหมด</option>
            {PLACE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_TH[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">หมวดหมู่</span>
          <select name="category" defaultValue={category ?? ""} className={select}>
            <option value="">ทั้งหมด</option>
            {CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.labelTh}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">จังหวัด</span>
          <select name="province" defaultValue={provinceSlug ?? ""} className={select}>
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
        <button type="submit" className="col-span-2 h-10 rounded-xl bg-ink text-sm font-medium text-white md:col-span-1">
          กรอง
        </button>
      </form>

      {data.items.length === 0 ? (
        <EmptyState title="ไม่พบสถานที่ตามเงื่อนไข" />
      ) : (
        <ul className="space-y-3">
          {data.items.map((p) => (
            <AdminPlaceRow key={p.id} place={p} allowDelete editHref={withParam("edit", p.id)} />
          ))}
        </ul>
      )}
      <AdminPager basePath="/admin/places" params={base} page={page} hasMore={data.hasMore} total={data.total} pageSize={PAGE_SIZE} />
    </>
  );
}

export default function AdminPlacesPage({ searchParams }: PageProps<"/admin/places">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <PlacesAdmin searchParams={searchParams} />
    </Suspense>
  );
}
