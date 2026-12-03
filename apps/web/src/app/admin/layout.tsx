import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminNav, AdminNavFallback } from "@/components/admin/AdminNav";
import { ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { requireMember } from "@/lib/api.server";

export const metadata: Metadata = { title: { default: "ระบบผู้ดูแล", template: "%s | ผู้ดูแล" }, robots: { index: false } };

/**
 * Server-side guard: children (and their admin API calls) render only for admins.
 * The API enforces the same rule on every /api/v1/admin route, so this is UX, not the boundary.
 */
async function AdminGuard({ children }: { children: ReactNode }) {
  const user = await requireMember("/admin");
  if (user.isBanned) return <ErrorPanel message="บัญชีนี้ถูกระงับ ไม่สามารถเข้าถึงระบบผู้ดูแลได้" />;
  if (user.role !== "admin") return <ErrorPanel message="หน้านี้สำหรับผู้ดูแลระบบเท่านั้น" />;
  return <>{children}</>;
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="font-display text-lg font-semibold">ระบบผู้ดูแล</p>
        <Suspense fallback={<AdminNavFallback />}>
          <AdminNav />
        </Suspense>
      </div>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <AdminGuard>{children}</AdminGuard>
      </Suspense>
    </div>
  );
}
