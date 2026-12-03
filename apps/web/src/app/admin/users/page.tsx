import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPager } from "@/components/admin/AdminPager";
import { ReasonAction, RoleToggle } from "@/components/admin/ReasonAction";
import { EmptyState, ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { getViewer, serverApi } from "@/lib/api.server";
import { cn } from "@/lib/cn";
import { formatCount, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "จัดการผู้ใช้" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PAGE_SIZE = 25;

async function UsersAdmin({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const role = one(sp.role) === "admin" ? "admin" : one(sp.role) === "member" ? "member" : undefined;
  const banned = one(sp.banned) === "true" ? "true" : one(sp.banned) === "false" ? "false" : undefined;
  const q = one(sp.q)?.trim().slice(0, 120) || undefined;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const base = new URLSearchParams();
  if (role) base.set("role", role);
  if (banned) base.set("banned", banned);
  if (q) base.set("q", q);

  const api = await serverApi();
  const [{ data, error }, me] = await Promise.all([api.api.v1.admin.users.get({ query: { role, banned, q, page, limit: PAGE_SIZE } }), getViewer()]);
  if (error || !data) return <ErrorPanel message="โหลดรายชื่อผู้ใช้ไม่สำเร็จ" />;

  return (
    <>
      <h1 className="mb-5 text-2xl font-semibold">
        ผู้ใช้ <span className="tabular text-base font-normal text-muted">({formatCount(data.total)})</span>
      </h1>
      <form action="/admin/users" className="mb-6 grid grid-cols-2 gap-3 rounded-panel border border-line bg-surface p-4 md:grid-cols-4 md:items-end">
        <label className="col-span-2 block text-sm md:col-span-1">
          <span className="mb-1 block text-xs text-muted">ชื่อหรืออีเมล</span>
          <input name="q" defaultValue={q} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">บทบาท</span>
          <select name="role" defaultValue={role ?? ""} className="h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm">
            <option value="">ทั้งหมด</option>
            <option value="member">สมาชิก</option>
            <option value="admin">ผู้ดูแล</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">สถานะบัญชี</span>
          <select name="banned" defaultValue={banned ?? ""} className="h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm">
            <option value="">ทั้งหมด</option>
            <option value="false">ปกติ</option>
            <option value="true">ถูกระงับ</option>
          </select>
        </label>
        <button type="submit" className="col-span-2 h-10 rounded-xl bg-ink text-sm font-medium text-white md:col-span-1">
          กรอง
        </button>
      </form>

      {data.items.length === 0 ? (
        <EmptyState title="ไม่พบผู้ใช้ตามเงื่อนไข" />
      ) : (
        <ul className="space-y-3">
          {data.items.map((u) => {
            const isSelf = me?.id === u.id;
            return (
              <li key={u.id} className="grid gap-3 rounded-2xl border border-line bg-surface p-4 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{u.name}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", u.role === "admin" ? "bg-ink text-white" : "bg-mist-deep text-ink-soft")}>
                      {u.role === "admin" ? "ผู้ดูแล" : "สมาชิก"}
                    </span>
                    {u.isBanned ? <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger">ถูกระงับ</span> : null}
                    {isSelf ? <span className="text-xs text-muted">(คุณ)</span> : null}
                  </p>
                  <p className="truncate text-sm text-muted">{u.email}</p>
                  <p className="text-xs text-muted">
                    สมัคร {formatDate(u.createdAt)} — <span className="tabular">{u.tripsCount}</span> ทริป, <span className="tabular">{u.placesSubmitted}</span> สถานที่ที่เสนอ
                  </p>
                  {u.isBanned && u.banReason ? (
                    <p className="mt-1 text-xs text-danger">
                      เหตุผล: {u.banReason} ({formatDate(u.bannedAt)})
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <RoleToggle userId={u.id} role={u.role} isSelf={isSelf} />
                  {isSelf ? null : u.isBanned ? (
                    <ReasonAction action={{ kind: "unban-user", userId: u.id }} />
                  ) : (
                    <ReasonAction action={{ kind: "ban-user", userId: u.id }} />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <AdminPager basePath="/admin/users" params={base} page={page} hasMore={data.hasMore} total={data.total} pageSize={PAGE_SIZE} />
    </>
  );
}

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <UsersAdmin searchParams={searchParams} />
    </Suspense>
  );
}
