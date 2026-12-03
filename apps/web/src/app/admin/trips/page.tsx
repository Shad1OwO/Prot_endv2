import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { PROVINCE_BY_SLUG, TRIP_VISIBILITIES, type ScanStatus } from "@tourism/shared";
import { AdminPager } from "@/components/admin/AdminPager";
import { ReasonAction } from "@/components/admin/ReasonAction";
import { EmptyState, ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { serverApi } from "@/lib/api.server";
import { isDisplayableImage } from "@/lib/images";
import { cn } from "@/lib/cn";
import { formatCount, formatDate, formatDuration, formatTHB } from "@/lib/format";

export const metadata: Metadata = { title: "จัดการทริป" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PAGE_SIZE = 20;
const SCAN_TH: Record<ScanStatus, string> = { pending_upload: "รออัปโหลด", scanning: "กำลังสแกน", clean: "ปลอดภัย", rejected: "ไม่ผ่าน" };

async function TripsAdmin({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const visibility = TRIP_VISIBILITIES.find((v) => v === one(sp.visibility));
  const provinceRaw = one(sp.province);
  const provinceSlug = provinceRaw && PROVINCE_BY_SLUG.has(provinceRaw) ? provinceRaw : undefined;
  const q = one(sp.q)?.trim().slice(0, 120) || undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const base = new URLSearchParams();
  if (visibility) base.set("visibility", visibility);
  if (provinceSlug) base.set("province", provinceSlug);
  if (q) base.set("q", q);

  const api = await serverApi();
  const { data, error } = await api.api.v1.admin.trips.get({ query: { visibility, provinceSlug, q, page, limit: PAGE_SIZE } });
  if (error || !data) return <ErrorPanel message="โหลดรายการทริปไม่สำเร็จ" />;

  return (
    <>
      <h1 className="mb-5 text-2xl font-semibold">
        ทริป <span className="tabular text-base font-normal text-muted">({formatCount(data.total)})</span>
      </h1>
      <form action="/admin/trips" className="mb-6 grid grid-cols-2 gap-3 rounded-panel border border-line bg-surface p-4 md:grid-cols-4 md:items-end">
        <label className="col-span-2 block text-sm">
          <span className="mb-1 block text-xs text-muted">ค้นหาชื่อทริปหรืออีเมลผู้เขียน</span>
          <input name="q" defaultValue={q} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">การมองเห็น</span>
          <select name="visibility" defaultValue={visibility ?? ""} className="h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm">
            <option value="">ทั้งหมด</option>
            <option value="public">สาธารณะ</option>
            <option value="private">ส่วนตัว</option>
          </select>
        </label>
        <button type="submit" className="h-10 rounded-xl bg-ink text-sm font-medium text-white">
          กรอง
        </button>
      </form>

      {data.items.length === 0 ? (
        <EmptyState title="ไม่พบทริปตามเงื่อนไข" />
      ) : (
        <ul className="space-y-3">
          {data.items.map((t) => (
            <li key={t.id} className="grid gap-4 rounded-2xl border border-line bg-surface p-4 md:grid-cols-[1fr_14rem]">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={cn("rounded-full px-2 py-0.5 font-medium", t.visibility === "public" ? "bg-ok-soft text-ok" : "bg-mist-deep text-ink-soft")}>
                    {t.visibility === "public" ? "สาธารณะ" : "ส่วนตัว"}
                  </span>
                  <span className="text-muted">
                    {t.primaryProvince.nameTh} / {formatDuration(t.daysCount, t.nightsCount)} / อัปเดต {formatDate(t.updatedAt)}
                  </span>
                </p>
                <p className="mt-1.5 font-medium">
                  {t.visibility === "public" ? (
                    <Link href={`/trips/${t.slug}`} className="hover:underline">
                      {t.title}
                    </Link>
                  ) : (
                    t.title
                  )}
                </p>
                <p className="text-sm text-muted">
                  {t.author.name} ({t.authorEmail}) — <span className="tabular text-marigold-deep">{formatTHB(t.totalBudget)}</span> — {t.stopsCount} จุดแวะ,{" "}
                  {formatCount(t.likesCount)} ถูกใจ, {formatCount(t.clonesCount)} คัดลอก
                </p>
                {t.media.length > 0 ? (
                  <ul className="mt-3 flex flex-wrap gap-2" aria-label="ไฟล์ที่แนบ">
                    {t.media.map((m) => (
                      <li key={m.id} className="w-20">
                        <div className="relative aspect-square overflow-hidden rounded-lg bg-mist-deep">
                          {m.scanStatus === "clean" && isDisplayableImage(m.publicUrl) ? <Image src={m.publicUrl} alt="" fill sizes="80px" className="object-cover" /> : null}
                        </div>
                        <p className={cn("mt-0.5 text-center text-[0.65rem]", m.scanStatus === "rejected" ? "text-danger" : "text-muted")}>{SCAN_TH[m.scanStatus]}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-end">
                {t.visibility === "public" ? <ReasonAction action={{ kind: "unpublish-trip", tripId: t.id }} /> : null}
                <ReasonAction action={{ kind: "delete-trip", tripId: t.id }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <AdminPager basePath="/admin/trips" params={base} page={page} hasMore={data.hasMore} total={data.total} pageSize={PAGE_SIZE} />
    </>
  );
}

export default function AdminTripsPage({ searchParams }: PageProps<"/admin/trips">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <TripsAdmin searchParams={searchParams} />
    </Suspense>
  );
}
