import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORIES } from "@tourism/shared";
import { AdminPlaceRow } from "@/components/admin/AdminPlaceRow";
import { EmptyState, ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { serverApi } from "@/lib/api.server";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/format";

export const metadata: Metadata = { title: "ภาพรวม" };

function Kpi({ label, value, tone, href }: { label: string; value: number; tone?: "warn" | "danger"; href?: string }) {
  const body = (
    <>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("tabular mt-1 font-display text-3xl font-semibold", tone === "warn" && "text-marigold-deep", tone === "danger" && "text-danger")}>
        {formatCount(value)}
      </dd>
    </>
  );
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      {href ? (
        <Link href={href} className="block hover:underline">
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}

async function Dashboard() {
  const api = await serverApi();
  const { data: s, error } = await api.api.v1.admin.stats.get();
  if (error || !s) return <ErrorPanel message="โหลดสถิติไม่สำเร็จ" />;
  const maxCategory = Math.max(1, ...Object.values(s.placesByCategory));

  return (
    <div className="space-y-10">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="สถานที่ที่อนุมัติ" value={s.totalApprovedPlaces} />
        <Kpi label="รอตรวจสอบ" value={s.pendingPlaces} tone={s.pendingPlaces > 0 ? "warn" : undefined} href="/admin/places?status=pending" />
        <Kpi label="ทริปสาธารณะ" value={s.publicTrips} href="/admin/trips?visibility=public" />
        <Kpi label="ทริปส่วนตัว" value={s.privateTrips} />
        <Kpi label="ผู้ใช้ทั้งหมด" value={s.totalUsers} href="/admin/users" />
        <Kpi label="ผู้ดูแล" value={s.adminUsers} />
        <Kpi label="บัญชีถูกระงับ" value={s.bannedUsers} tone={s.bannedUsers > 0 ? "danger" : undefined} href="/admin/users?banned=true" />
        <Kpi label="ไม่อนุมัติ" value={s.rejectedPlaces} />
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="by-category" className="rounded-panel border border-line bg-surface p-5">
          <h2 id="by-category" className="mb-4 text-lg font-semibold">
            สถานที่ตามหมวดหมู่
          </h2>
          <ul className="space-y-2.5">
            {CATEGORIES.map((c) => {
              const n = s.placesByCategory[c.code];
              return (
                <li key={c.code} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm">
                  <span className="flex items-center gap-1.5">
                    <CategoryIcon category={c.code} aria-hidden className="size-4" style={{ color: c.colorHex }} />
                    {c.labelTh}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-mist-deep" aria-hidden>
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${(n / maxCategory) * 100}%` }} />
                  </span>
                  <span className="tabular text-right">{formatCount(n)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="media-health" className="rounded-panel border border-line bg-surface p-5">
          <h2 id="media-health" className="mb-4 text-lg font-semibold">
            ระบบสแกนไฟล์ (ClamAV)
          </h2>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <MiniStat label="กำลังสแกน" value={s.media.scanning} />
            <MiniStat label="ปลอดภัย" value={s.media.clean} />
            <MiniStat label="ไม่ผ่าน" value={s.media.rejected} danger={s.media.rejected > 0} />
            <MiniStat label="คิวรอ" value={s.media.queueWaiting} />
            <MiniStat label="กำลังทำ" value={s.media.queueActive} />
            <MiniStat label="ล้มเหลว" value={s.media.queueFailed} danger={s.media.queueFailed > 0} />
          </dl>
          <p className="mt-4 text-xs text-muted">ตัวเลขคิวมาจาก BullMQ ดูกราฟย้อนหลังได้ใน Grafana</p>
        </section>
      </div>

      <section aria-labelledby="pending-queue">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 id="pending-queue" className="text-xl font-semibold">
            คิวรอตรวจสอบ
          </h2>
          <Link href="/admin/places?status=pending" className="text-sm font-medium underline underline-offset-4">
            ดูทั้งหมด ({formatCount(s.pendingPlaces)})
          </Link>
        </div>
        {s.recentPending.length === 0 ? (
          <EmptyState title="ไม่มีสถานที่รอตรวจ">ข้อเสนอใหม่จากสมาชิกจะแสดงที่นี่</EmptyState>
        ) : (
          <ul className="space-y-3">
            {s.recentPending.map((p) => (
              <AdminPlaceRow key={p.id} place={p} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function MiniStat({ label, value, danger = false }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="rounded-xl bg-mist p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={cn("tabular mt-0.5 text-xl font-semibold", danger && "text-danger")}>{formatCount(value)}</dd>
    </div>
  );
}

export default function AdminHome() {
  return (
    <>
      <h1 className="sr-only">ภาพรวมระบบ</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Dashboard />
      </Suspense>
    </>
  );
}
