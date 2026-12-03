import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BedDouble, Copy, Eye, PencilLine } from "lucide-react";
import { REGION_BY_CODE, type TripItemDTO } from "@tourism/shared";
import { CloneTripButton } from "@/components/trips/CloneTripButton";
import { BudgetBar } from "@/components/ui/BudgetBar";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { CoverImage } from "@/components/ui/CoverImage";
import { ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { LikeButton } from "@/components/ui/LikeButton";
import { getTripDetail, getViewer } from "@/lib/api.server";
import { isDisplayableImage } from "@/lib/images";
import { formatCostRange, formatCount, formatDate, formatDuration, formatTHB } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/trips/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { data } = await getTripDetail(slug);
  if (!data) return { title: "ไม่พบทริป" };
  return {
    title: data.title,
    description: `${formatDuration(data.daysCount, data.nightsCount)} ที่${data.primaryProvince.nameTh} งบรวม ${formatTHB(data.totalBudget)} โดย ${data.author.name}`,
    robots: data.visibility === "public" ? undefined : { index: false },
  };
}

function groupByDay(items: TripItemDTO[], days: number): TripItemDTO[][] {
  const out: TripItemDTO[][] = Array.from({ length: days }, () => []);
  for (const item of items) out[item.dayNumber - 1]?.push(item);
  for (const day of out) day.sort((a, b) => a.sortOrder - b.sortOrder);
  return out;
}

async function TripDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ data: trip, error }, viewer] = await Promise.all([getTripDetail(slug), getViewer().catch(() => null)]);
  if (error?.status === 404) notFound();
  if (error || !trip) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <ErrorPanel message="ไม่สามารถโหลดทริปได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" />
      </div>
    );
  }
  const region = REGION_BY_CODE[trip.primaryProvince.regionCode];
  const days = groupByDay(trip.items, trip.daysCount);
  const canInteract = viewer !== null && !viewer.isBanned;
  const gallery = trip.gallery.filter((m) => isDisplayableImage(m.publicUrl));
  const perDay = trip.totalBudget !== null ? Math.round(trip.totalBudget / Math.max(1, trip.daysCount)) : null;

  return (
    <article className="mx-auto max-w-6xl px-4 pt-6">
      {trip.visibility !== "public" ? (
        <p role="status" className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          ทริปนี้เป็นแบบส่วนตัว มีเพียงคุณที่มองเห็น{" "}
          <Link href={`/my-trips/${trip.id}/edit`} className="font-medium underline underline-offset-4">
            แก้ไขและเผยแพร่
          </Link>
        </p>
      ) : null}

      <header className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-end">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: region.colorHex }} />
            {trip.provinces.map((p, i) => (
              <span key={p.id}>
                <Link href={`/provinces/${p.slug}`} className="hover:text-ink hover:underline">
                  {p.nameTh}
                </Link>
                {i < trip.provinces.length - 1 ? "," : ""}
              </span>
            ))}
            <span aria-hidden>/</span>
            {formatDuration(trip.daysCount, trip.nightsCount)}
          </p>
          <h1 className="mt-2 text-3xl font-bold leading-tight sm:text-5xl">{trip.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted">
            <span className="flex items-center gap-2">
              {trip.author.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- avatar hosts vary
                <img src={trip.author.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full object-cover" />
              ) : (
                <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-mist-deep font-display text-xs font-semibold text-ink">
                  {trip.author.name.slice(0, 1)}
                </span>
              )}
              <span className="text-ink">{trip.author.name}</span>
            </span>
            {trip.publishedAt ? <span>เผยแพร่ {formatDate(trip.publishedAt)}</span> : null}
            <span className="flex items-center gap-1">
              <Eye aria-hidden className="size-4" />
              <span className="tabular">{formatCount(trip.viewsCount)}</span> ครั้ง
            </span>
            <span className="flex items-center gap-1">
              <Copy aria-hidden className="size-4" />
              คัดลอกไป <span className="tabular">{formatCount(trip.clonesCount)}</span> ครั้ง
            </span>
          </div>
          {trip.clonedFrom ? (
            <p className="mt-2 text-sm text-muted">
              ปรับมาจากทริป{" "}
              <Link href={`/trips/${trip.clonedFrom.slug}`} className="underline underline-offset-4">
                {trip.clonedFrom.title}
              </Link>
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          {trip.isOwner ? (
            <Link
              href={`/my-trips/${trip.id}/edit`}
              className="flex items-center justify-center gap-2 rounded-full border border-ink px-5 py-2.5 font-medium hover:bg-surface"
            >
              <PencilLine aria-hidden className="size-4" />
              แก้ไขทริปนี้
            </Link>
          ) : trip.visibility === "public" ? (
            <CloneTripButton tripId={trip.id} signedIn={canInteract} returnTo={`/trips/${trip.slug}`} />
          ) : null}
          {trip.visibility === "public" ? (
            <LikeButton kind="trip" id={trip.id} initialLiked={trip.likedByMe} initialCount={trip.likesCount} signedIn={canInteract} returnTo={`/trips/${trip.slug}`} />
          ) : null}
        </div>
      </header>

      {isDisplayableImage(trip.coverImageUrl) ? (
        <div className="relative mt-8 aspect-[21/9] overflow-hidden rounded-panel bg-mist-deep">
          <Image src={trip.coverImageUrl} alt="" fill priority sizes="(min-width: 1152px) 1152px, 100vw" className="object-cover" />
        </div>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0">
          {trip.summaryReview ? (
            <section aria-labelledby="review" className="mb-10">
              <h2 id="review" className="mb-3 text-2xl font-semibold">
                รีวิวจากผู้เดินทาง
              </h2>
              <p className="whitespace-pre-line text-[1.05rem] leading-8">{trip.summaryReview}</p>
            </section>
          ) : null}

          <section aria-labelledby="itinerary">
            <h2 id="itinerary" className="mb-5 text-2xl font-semibold">
              แผนการเดินทาง
            </h2>
            <ol className="space-y-8">
              {days.map((stops, i) => (
                <li key={i}>
                  <h3 className="mb-3 flex items-baseline gap-3 text-lg font-semibold">
                    <span className="tabular rounded-md bg-ink px-2 py-0.5 text-sm text-white">วันที่ {i + 1}</span>
                    {stops.length === 0 ? <span className="text-sm font-normal text-muted">วันพักผ่อน ไม่มีจุดแวะที่บันทึกไว้</span> : null}
                  </h3>
                  <ol className="relative space-y-3 border-l-2 border-dashed border-line pl-5">
                    {stops.map((stop) => (
                      <li key={stop.id} className="relative">
                        <span aria-hidden className="absolute -left-[1.6rem] top-5 size-3 rounded-full border-2 border-surface" style={{ backgroundColor: region.colorHex }} />
                        <div className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
                          <CoverImage
                            url={stop.place.coverImageUrl}
                            alt={stop.place.nameTh}
                            category={stop.place.category}
                            regionCode={stop.place.regionCode}
                            sizes="96px"
                            className="size-20 shrink-0 rounded-xl sm:size-24"
                          />
                          <div className="min-w-0 flex-1">
                            <Link href={`/places/${stop.place.slug}`} className="font-medium hover:underline">
                              {stop.place.nameTh}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                              <CategoryChip category={stop.place.category} />
                              <span>{stop.place.districtName}</span>
                            </div>
                            {stop.visitNote ? <p className="mt-2 text-sm">{stop.visitNote}</p> : null}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs text-muted">จ่ายจริง</p>
                            <p className="tabular font-semibold text-marigold-deep">
                              {stop.spentAmount !== null ? formatTHB(stop.spentAmount) : <span className="text-xs font-normal text-muted">{formatCostRange(stop.place.estimatedCostMin, stop.place.estimatedCostMax)}</span>}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
          </section>

          {gallery.length > 0 ? (
            <section aria-labelledby="gallery" className="mt-12">
              <h2 id="gallery" className="mb-4 text-2xl font-semibold">
                ภาพจากทริป
              </h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {gallery.map((m) => (
                  <li key={m.id} className="relative aspect-square overflow-hidden rounded-2xl bg-mist-deep">
                    <Image src={m.publicUrl ?? ""} alt={`ภาพจากทริป ${trip.title}`} fill sizes="(min-width: 640px) 33vw, 50vw" className="object-cover" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="h-fit space-y-5 rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-24" aria-labelledby="receipt">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="receipt" className="text-lg font-semibold">
              ใบเสร็จทริป
            </h2>
            <p className="text-xs text-muted">{formatDuration(trip.daysCount, trip.nightsCount)}</p>
          </div>
          <div className="border-y border-dashed border-line py-4">
            <p className="text-xs text-muted">งบรวมที่ใช้จริง</p>
            <p className="tabular font-display text-4xl font-bold text-marigold-deep">{formatTHB(trip.totalBudget)}</p>
            {perDay !== null ? <p className="tabular mt-1 text-sm text-muted">เฉลี่ย {formatTHB(perDay)} ต่อวัน</p> : null}
          </div>
          {trip.budgetBreakdown && trip.totalBudget !== null ? (
            <BudgetBar breakdown={trip.budgetBreakdown} total={trip.totalBudget} />
          ) : (
            <p className="text-sm text-muted">ผู้เขียนยังไม่ได้แยกรายการค่าใช้จ่าย</p>
          )}
          {trip.accommodationName ? (
            <div className="flex items-start gap-2 rounded-xl bg-mist p-3 text-sm">
              <BedDouble aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
              <div>
                <p className="font-medium">{trip.accommodationName}</p>
                {trip.accommodationCost !== null ? <p className="tabular text-muted">ค่าที่พักรวม {formatTHB(trip.accommodationCost)}</p> : null}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </article>
  );
}

export default function TripDetailPage({ params }: PageProps<"/trips/[slug]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 px-4 pt-10" aria-busy="true" aria-label="กำลังโหลดทริป">
          <Skeleton className="h-14 w-3/4" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <TripDetail params={params} />
    </Suspense>
  );
}
