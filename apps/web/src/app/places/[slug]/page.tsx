import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, ExternalLink, MapPin, Route } from "lucide-react";
import { REGION_BY_CODE, googleMapsUrl } from "@tourism/shared";
import { PlaceCard } from "@/components/places/PlaceCard";
import { AddToTripButton } from "@/components/trips/AddToTripButton";
import { TripGrid } from "@/components/trips/TripCard";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { CoverImage } from "@/components/ui/CoverImage";
import { ErrorPanel, SectionHeading, Skeleton } from "@/components/ui/Feedback";
import { LikeButton } from "@/components/ui/LikeButton";
import { getPlaceDetail, getViewer } from "@/lib/api.server";
import { isDisplayableImage } from "@/lib/images";
import { formatCostRange, formatCount } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/places/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { data } = await getPlaceDetail(slug);
  if (!data) return { title: "ไม่พบสถานที่" };
  return {
    title: `${data.nameTh} ${data.provinceNameTh}`,
    description: data.descriptionTh.slice(0, 160),
  };
}

async function PlaceDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ data: place, error }, viewer] = await Promise.all([getPlaceDetail(slug), getViewer().catch(() => null)]);
  if (error?.status === 404) notFound();
  if (error || !place) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <ErrorPanel message="ไม่สามารถโหลดข้อมูลสถานที่ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง" />
      </div>
    );
  }
  const region = REGION_BY_CODE[place.regionCode];
  const gallery = place.gallery.filter((m) => isDisplayableImage(m.publicUrl));
  const canInteract = viewer !== null && !viewer.isBanned;

  return (
    <article className="mx-auto max-w-6xl px-4 pt-6">
      <nav aria-label="breadcrumb" className="text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: region.colorHex }} />
            {region.nameTh}
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/provinces/${place.provinceSlug}`} className="hover:text-ink hover:underline">
              {place.provinceNameTh}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/explore?province=${place.provinceSlug}&category=${place.category}`} className="hover:text-ink hover:underline">
              {place.districtName}
            </Link>
          </li>
        </ol>
      </nav>

      {place.status !== "approved" ? (
        <p role="status" className="mt-4 rounded-xl border border-marigold/40 bg-marigold-soft px-4 py-3 text-sm">
          {place.status === "pending"
            ? "สถานที่นี้กำลังรอผู้ดูแลตรวจสอบ — มีเพียงคุณและผู้ดูแลที่มองเห็นหน้านี้"
            : "สถานที่นี้ไม่ผ่านการตรวจสอบ และจะไม่แสดงต่อสาธารณะ"}
        </p>
      ) : null}

      <header className="mt-4">
        <CategoryChip category={place.category} />
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl">{place.nameTh}</h1>
        {place.nameEn ? <p className="mt-1 text-lg text-muted">{place.nameEn}</p> : null}
      </header>

      <div className="mt-6 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <CoverImage
          url={place.coverImageUrl}
          alt={place.nameTh}
          category={place.category}
          regionCode={place.regionCode}
          sizes="(min-width: 640px) 66vw, 100vw"
          className="aspect-[16/10] w-full rounded-panel"
          priority
        />
        {gallery.length > 0 ? (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-1 sm:grid-rows-2">
            {gallery.slice(0, 2).map((m) => (
              <li key={m.id} className="relative aspect-square overflow-hidden rounded-2xl bg-mist-deep sm:aspect-auto">
                <Image src={m.publicUrl ?? ""} alt={`ภาพจากชุมชน ${place.nameTh}`} fill sizes="(min-width: 640px) 33vw, 33vw" className="object-cover" />
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div>
          <p className="whitespace-pre-line text-[1.05rem] leading-8">{place.descriptionTh}</p>
          {place.tags.length > 0 ? (
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="แท็ก">
              {place.tags.map((t) => (
                <li key={t} className="rounded-md bg-mist-deep px-2 py-0.5 text-sm text-ink-soft">
                  #{t}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <aside className="h-fit space-y-4 rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-24">
          <div>
            <p className="text-xs text-muted">ค่าใช้จ่ายโดยประมาณต่อคน</p>
            <p className="tabular font-display text-2xl font-semibold text-marigold-deep">
              {formatCostRange(place.estimatedCostMin, place.estimatedCostMax)}
            </p>
          </div>
          {place.openingHours ? (
            <p className="flex items-start gap-2 text-sm">
              <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
              {place.openingHours}
            </p>
          ) : null}
          <p className="flex items-start gap-2 text-sm">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            {place.districtName}, {place.provinceNameTh}
          </p>
          <p className="flex items-start gap-2 text-sm">
            <Route aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            อยู่ในทริปของชุมชน {formatCount(place.tripInclusionsCount)} ทริป
          </p>
          <a
            href={googleMapsUrl(place.latitude, place.longitude)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-sm font-medium underline underline-offset-4"
          >
            เปิดใน Google Maps
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
          {place.status === "approved" ? (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <LikeButton
                kind="place"
                id={place.id}
                initialLiked={place.likedByMe}
                initialCount={place.likesCount}
                signedIn={canInteract}
                returnTo={`/places/${place.slug}`}
              />
              {canInteract ? <AddToTripButton placeId={place.id} placeName={place.nameTh} /> : null}
            </div>
          ) : null}
        </aside>
      </div>

      {place.relatedTrips.length > 0 ? (
        <section aria-labelledby="related-trips" className="mt-16">
          <SectionHeading id="related-trips" title="ทริปที่แวะที่นี่" description="ดูว่าคนอื่นจัดวันและใช้งบอย่างไร" />
          <TripGrid trips={place.relatedTrips} />
        </section>
      ) : null}

      {place.nearby.length > 0 ? (
        <section aria-labelledby="nearby" className="mt-16">
          <SectionHeading id="nearby" title="ที่เที่ยวใกล้เคียง" description="ภายในรัศมี 25 กม." />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {place.nearby.map((p) => (
              <PlaceCard key={p.id} place={p} />
            ))}
          </div>
        </section>
      ) : null}
    </article>
  );
}

export default function PlaceDetailPage({ params }: PageProps<"/places/[slug]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 px-4 pt-10" aria-busy="true" aria-label="กำลังโหลด">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="aspect-[16/10] w-full" />
        </div>
      }
    >
      <PlaceDetail params={params} />
    </Suspense>
  );
}
