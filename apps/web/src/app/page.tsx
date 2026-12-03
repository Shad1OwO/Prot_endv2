import { Suspense } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { CATEGORIES } from "@tourism/shared";
import { ThailandInteractiveMap } from "@/components/map/ThailandInteractiveMap";
import { PlaceGrid } from "@/components/places/PlaceCard";
import { TripGrid } from "@/components/trips/TripCard";
import { CardGridSkeleton, EmptyState, ErrorPanel, SectionHeading, Skeleton } from "@/components/ui/Feedback";
import { getHomeHighlights, serverApi } from "@/lib/api.server";
import { CategoryIcon } from "@/lib/categories";
import { formatCount } from "@/lib/format";

async function HomeMap() {
  const api = await serverApi();
  const { data } = await api.api.v1.geography.tree.get();
  return <ThailandInteractiveMap regions={data?.regions} />;
}

async function HomeTotals() {
  const { data } = await getHomeHighlights();
  if (!data) return null;
  const stats = [
    { value: data.totals.places, label: "สถานที่ที่ตรวจสอบแล้ว" },
    { value: data.totals.publicTrips, label: "ทริปจริงจากชุมชน" },
    { value: data.totals.provincesCovered, label: "จังหวัดที่มีข้อมูล" },
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      {stats.map((s) => (
        <div key={s.label}>
          <dt className="text-xs text-muted">{s.label}</dt>
          <dd className="tabular font-display text-2xl font-semibold">{formatCount(s.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

async function HomeHighlights() {
  const { data, error } = await getHomeHighlights();
  if (error || !data) return <ErrorPanel message="ไม่สามารถโหลดข้อมูลหน้าแรกได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" />;
  return (
    <div className="space-y-16">
      <section aria-labelledby="trending-trips">
        <SectionHeading
          id="trending-trips"
          title="ทริปมาแรงจากชุมชน"
          description="ทริปที่คนกดถูกใจและคัดลอกไปใช้มากที่สุดในช่วงนี้ พร้อมงบที่ใช้จริง"
          action={
            <Link href="/trips" className="text-sm font-medium underline underline-offset-4">
              ดูทริปทั้งหมด
            </Link>
          }
        />
        {data.trendingTrips.length > 0 ? (
          <TripGrid trips={data.trendingTrips} />
        ) : (
          <EmptyState title="ยังไม่มีทริปสาธารณะ">เป็นคนแรกที่แชร์ทริปพร้อมงบจริงของคุณ</EmptyState>
        )}
      </section>
      <section aria-labelledby="popular-places">
        <SectionHeading
          id="popular-places"
          title="สถานที่ยอดนิยม"
          description="จัดอันดับจากยอดถูกใจและจำนวนทริปที่แวะ"
          action={
            <Link href="/explore" className="text-sm font-medium underline underline-offset-4">
              สำรวจเพิ่มเติม
            </Link>
          }
        />
        <PlaceGrid places={data.popularPlaces} />
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 pb-8 pt-8 sm:pt-12">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            <h1 className="text-[2.1rem] font-bold leading-[1.15] sm:text-5xl">
              เที่ยวทั่วไทย
              <br />
              ด้วย<span className="text-marigold-deep">งบจริง</span>จากคนที่ไปมาแล้ว
            </h1>
            <p className="mt-4 max-w-xl text-base text-muted sm:text-lg">
              เลือกภูมิภาคบนแผนที่ ดูสถานที่ที่ชุมชนตรวจสอบแล้ว แล้วคัดลอกทริปที่ชอบไปปรับเป็นของคุณได้ในคลิกเดียว
            </p>
          </div>
          <div className="flex flex-col gap-5 lg:items-end">
            <div className="flex flex-wrap gap-3">
              <Link href="/explore" className="rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft">
                สำรวจสถานที่
              </Link>
              <Link
                href="/ai-planner"
                className="flex items-center gap-2 rounded-full border border-ink px-5 py-2.5 font-medium hover:bg-surface"
              >
                <Sparkles aria-hidden className="size-4" />
                ให้ AI ช่วยวางแผน
              </Link>
            </div>
            <Suspense fallback={<Skeleton className="h-14 w-72" />}>
              <HomeTotals />
            </Suspense>
          </div>
        </div>
      </section>

      <section aria-label="แผนที่ประเทศไทย" className="mx-auto max-w-6xl px-4">
        <Suspense fallback={<ThailandInteractiveMap />}>
          <HomeMap />
        </Suspense>
      </section>

      <section aria-labelledby="categories" className="mx-auto mt-14 max-w-6xl px-4">
        <h2 id="categories" className="mb-4 text-2xl font-semibold">
          เที่ยวแบบไหนดี
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {CATEGORIES.map((c) => {
            return (
              <li key={c.code}>
                <Link
                  href={`/explore?category=${c.code}`}
                  className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-ink/30"
                >
                  <CategoryIcon category={c.code} aria-hidden className="size-6" style={{ color: c.colorHex }} strokeWidth={1.75} />
                  <span className="font-medium leading-tight">{c.labelTh}</span>
                  <span className="line-clamp-2 text-xs text-muted">{c.descriptionTh}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mx-auto mt-16 max-w-6xl px-4">
        <Suspense fallback={<CardGridSkeleton />}>
          <HomeHighlights />
        </Suspense>
      </div>
    </>
  );
}
