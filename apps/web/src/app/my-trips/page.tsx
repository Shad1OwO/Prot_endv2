import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { TripCard } from "@/components/trips/TripCard";
import { CardGridSkeleton, EmptyState, ErrorPanel } from "@/components/ui/Feedback";
import { getProvinceIdMap, requireMember, serverApi } from "@/lib/api.server";
import { NewTripForm } from "./NewTripForm";

export const metadata: Metadata = { title: "ทริปของฉัน", robots: { index: false } };

async function MyTrips() {
  const user = await requireMember("/my-trips");
  const api = await serverApi();
  const [{ data, error }, provinceIds] = await Promise.all([api.api.v1["my-trips"].get({ query: {} }), getProvinceIdMap()]);
  if (error || !data) return <ErrorPanel message="โหลดทริปของคุณไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" />;
  const drafts = data.items.filter((t) => t.visibility === "private");
  const published = data.items.filter((t) => t.visibility === "public");

  return (
    <>
      {user.isBanned ? (
        <ErrorPanel className="mb-6" message="บัญชีของคุณถูกระงับ คุณยังดูทริปได้ แต่ไม่สามารถสร้างหรือแก้ไขได้" />
      ) : provinceIds ? (
        <div className="mb-10 flex flex-wrap items-start gap-3">
          <NewTripForm provinceIds={provinceIds} />
          <Link href="/ai-planner" className="flex items-center gap-2 rounded-full border border-ink px-5 py-2.5 font-medium hover:bg-surface">
            <Sparkles aria-hidden className="size-4" />
            ให้ AI ร่างแผนให้
          </Link>
        </div>
      ) : null}

      <section aria-labelledby="drafts">
        <h2 id="drafts" className="mb-4 text-2xl font-semibold">
          ฉบับร่าง <span className="tabular text-base font-normal text-muted">({drafts.length})</span>
        </h2>
        {drafts.length === 0 ? (
          <EmptyState title="ยังไม่มีทริปร่าง">สร้างทริปใหม่ คัดลอกจากทริปของชุมชน หรือบันทึกแผนจาก AI</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {drafts.map((t) => (
              <TripCard key={t.id} trip={t} href={`/my-trips/${t.id}/edit`} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="published" className="mt-14">
        <h2 id="published" className="mb-4 text-2xl font-semibold">
          เผยแพร่แล้ว <span className="tabular text-base font-normal text-muted">({published.length})</span>
        </h2>
        {published.length === 0 ? (
          <EmptyState title="ยังไม่ได้เผยแพร่ทริป">เมื่อเที่ยวเสร็จ ใส่งบที่ใช้จริงและรีวิว แล้วเผยแพร่ให้คนอื่นนำไปใช้</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {published.map((t) => (
              <TripCard key={t.id} trip={t} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export default function MyTripsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8">
      <h1 className="mb-6 text-3xl font-bold sm:text-4xl">ทริปของฉัน</h1>
      <Suspense fallback={<CardGridSkeleton />}>
        <MyTrips />
      </Suspense>
    </div>
  );
}
