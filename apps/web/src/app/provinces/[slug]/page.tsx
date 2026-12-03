import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Sparkles } from "lucide-react";
import { CATEGORIES, PROVINCE_BY_SLUG } from "@tourism/shared";
import { ProvinceSilhouette } from "@/components/map/ProvinceSilhouette";
import { PlaceCard } from "@/components/places/PlaceCard";
import { TripGrid } from "@/components/trips/TripCard";
import { EmptyState, ErrorPanel, SectionHeading, Skeleton } from "@/components/ui/Feedback";
import { serverApi } from "@/lib/api.server";
import { CategoryIcon } from "@/lib/categories";
import { isDisplayableImage } from "@/lib/images";
import { formatCount, formatTHB } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/provinces/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const province = PROVINCE_BY_SLUG.get(slug);
  if (!province) return { title: "ไม่พบจังหวัด" };
  return {
    title: `เที่ยว${province.nameTh}`,
    description: `สถานที่เที่ยว ร้านอาหาร คาเฟ่ ที่พัก และทริปพร้อมงบจริงใน${province.nameTh} (${province.nameEn})`,
  };
}

async function ProvinceHub({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!PROVINCE_BY_SLUG.has(slug)) notFound();
  const api = await serverApi();
  const { data, error } = await api.api.v1.provinces({ slug }).hub.get();
  if (error?.status === 404) notFound();
  if (error || !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <ErrorPanel message="ไม่สามารถโหลดข้อมูลจังหวัดได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" />
      </div>
    );
  }
  const { province, stats, placesByCategory, topTrips, neighbours } = data;
  const hero = isDisplayableImage(province.heroImageUrl) ? province.heroImageUrl : null;
  const filledCategories = CATEGORIES.filter((c) => (placesByCategory[c.code]?.length ?? 0) > 0);

  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        {hero ? (
          <>
            <Image src={hero} alt="" fill priority sizes="100vw" className="object-cover" />
            <div className="absolute inset-0 bg-linear-to-t from-ink/85 via-ink/50 to-ink/20" />
          </>
        ) : (
          <div className="contour absolute inset-0" style={{ backgroundColor: province.regionColorHex }}>
            <div className="absolute inset-0 bg-linear-to-t from-ink/80 to-ink/30" />
          </div>
        )}
        <div className="relative mx-auto grid max-w-6xl gap-6 px-4 pb-10 pt-16 text-white sm:pt-24 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <p className="text-sm text-white/80">
              <Link href={`/explore`} className="underline-offset-4 hover:underline">
                {province.regionNameTh}
              </Link>
            </p>
            <h1 className="mt-1 text-4xl font-bold sm:text-6xl">{province.nameTh}</h1>
            <p className="mt-1 text-lg text-white/80">{province.nameEn}</p>
            <p className="mt-4 max-w-2xl text-white/90">{province.overviewTh}</p>
          </div>
          <ProvinceSilhouette isoCode={province.isoCode} color="#FFFFFF" className="hidden h-44 w-36 opacity-90 md:block" />
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4">
        <dl className="-mt-px grid grid-cols-2 gap-px overflow-hidden rounded-b-panel border border-t-0 border-line bg-line sm:grid-cols-4">
          <Stat label="สถานที่" value={formatCount(stats.placeCount)} />
          <Stat label="ทริปจากชุมชน" value={formatCount(stats.publicTripCount)} />
          <Stat label="งบเฉลี่ยต่อวัน" value={stats.avgDailyBudget !== null ? formatTHB(stats.avgDailyBudget) : "ยังไม่มีข้อมูล"} money />
          <div className="col-span-2 bg-surface p-4 sm:col-span-1">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <CalendarDays aria-hidden className="size-3.5" />
              ช่วงที่เหมาะ
            </dt>
            <dd className="mt-1 text-sm font-medium">{province.bestSeasonTh}</dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={`/ai-planner?province=${province.slug}`}
            className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft"
          >
            <Sparkles aria-hidden className="size-4" />
            วางแผนเที่ยว{province.nameTh}ด้วย AI
          </Link>
          <Link href={`/explore?province=${province.slug}`} className="rounded-full border border-ink px-5 py-2.5 font-medium hover:bg-surface">
            ดูสถานที่ทั้งหมด
          </Link>
        </div>

        <section aria-labelledby="province-trips" className="mt-14">
          <SectionHeading
            id="province-trips"
            title={`ทริปจริงใน${province.nameTh}`}
            description="เรียงตามความนิยมในชุมชน กดเข้าไปดูงบและคัดลอกไปใช้ได้"
            action={
              <Link href={`/trips?province=${province.slug}`} className="text-sm font-medium underline underline-offset-4">
                ดูทั้งหมด
              </Link>
            }
          />
          {topTrips.length > 0 ? (
            <TripGrid trips={topTrips} />
          ) : (
            <EmptyState title={`ยังไม่มีทริปสาธารณะใน${province.nameTh}`}>ลองให้ AI ช่วยร่างแผน แล้วแชร์ทริปจริงของคุณเป็นคนแรก</EmptyState>
          )}
        </section>

        {filledCategories.length > 0 ? (
          <nav aria-label="ไปยังหมวดหมู่" className="scrollbar-none mt-14 flex gap-2 overflow-x-auto">
            {filledCategories.map((c) => (
              <a key={c.code} href={`#cat-${c.code}`} className="shrink-0 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm hover:border-ink/30">
                {c.labelTh} <span className="tabular text-muted">{placesByCategory[c.code]?.length ?? 0}</span>
              </a>
            ))}
          </nav>
        ) : null}

        {filledCategories.map((c) => {
          const list = placesByCategory[c.code] ?? [];
          return (
            <section key={c.code} id={`cat-${c.code}`} aria-labelledby={`cat-${c.code}-title`} className="mt-12">
              <div className="mb-4 flex items-end justify-between gap-3">
                <h2 id={`cat-${c.code}-title`} className="flex items-center gap-2 text-2xl font-semibold">
                  <CategoryIcon category={c.code} aria-hidden className="size-6" style={{ color: c.colorHex }} strokeWidth={1.75} />
                  {c.labelTh}
                </h2>
                <Link
                  href={`/explore?province=${province.slug}&category=${c.code}`}
                  className="shrink-0 text-sm font-medium underline underline-offset-4"
                >
                  ดูเพิ่ม
                </Link>
              </div>
              <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
                {list.map((p) => (
                  <div key={p.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                    <PlaceCard place={p} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}

        {filledCategories.length === 0 ? (
          <EmptyState className="mt-12" title="ยังไม่มีสถานที่ในจังหวัดนี้">
            <Link href="/places/new" className="font-medium text-ink underline underline-offset-4">
              เสนอสถานที่ที่คุณรู้จัก
            </Link>
          </EmptyState>
        ) : null}

        {neighbours.length > 0 ? (
          <section aria-labelledby="neighbours" className="mt-14">
            <h2 id="neighbours" className="mb-3 text-xl font-semibold">
              จังหวัดใกล้เคียง
            </h2>
            <ul className="flex flex-wrap gap-2">
              {neighbours.map((n) => (
                <li key={n.slug}>
                  <Link href={`/provinces/${n.slug}`} className="block rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm hover:border-ink/30">
                    {n.nameTh}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}

function Stat({ label, value, money = false }: { label: string; value: string; money?: boolean }) {
  return (
    <div className="bg-surface p-4">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`tabular mt-1 font-display text-xl font-semibold ${money ? "text-marigold-deep" : ""}`}>{value}</dd>
    </div>
  );
}

function HubSkeleton() {
  return (
    <div aria-busy="true" aria-label="กำลังโหลดข้อมูลจังหวัด">
      <Skeleton className="h-72 rounded-none" />
      <div className="mx-auto mt-6 max-w-6xl space-y-4 px-4">
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

export default function ProvinceHubPage({ params }: PageProps<"/provinces/[slug]">) {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <ProvinceHub params={params} />
    </Suspense>
  );
}
