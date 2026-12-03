import Link from "next/link";
import { Heart, MapPin, Route } from "lucide-react";
import type { PlaceCardDTO } from "@tourism/shared";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { CoverImage } from "@/components/ui/CoverImage";
import { formatCostRange, formatCount, formatDistance } from "@/lib/format";

export function PlaceCard({ place, priority = false }: { place: PlaceCardDTO; priority?: boolean }) {
  const distance = formatDistance(place.distanceKm);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-ink/30">
      <CoverImage
        url={place.coverImageUrl}
        alt={place.nameTh}
        category={place.category}
        regionCode={place.regionCode}
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        className="aspect-[4/3] w-full"
        priority={priority}
      />
      {distance ? (
        <span className="tabular absolute left-3 top-3 rounded-full bg-ink/85 px-2.5 py-0.5 text-xs font-medium text-white">
          {distance}
        </span>
      ) : null}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <CategoryChip category={place.category} className="self-start" />
        <h3 className="text-lg font-semibold leading-snug">
          <Link href={`/places/${place.slug}`} className="after:absolute after:inset-0 group-hover:underline">
            {place.nameTh}
          </Link>
        </h3>
        <p className="flex items-center gap-1 text-sm text-muted">
          <MapPin aria-hidden className="size-3.5 shrink-0" />
          {place.districtName}, {place.provinceNameTh}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-sm">
          <span className="tabular font-semibold text-marigold-deep">{formatCostRange(place.estimatedCostMin, place.estimatedCostMax)}</span>
          <span className="flex items-center gap-3 text-muted">
            <span className="flex items-center gap-1" title="ถูกใจ">
              <Heart aria-hidden className="size-3.5" />
              <span className="tabular">{formatCount(place.likesCount)}</span>
              <span className="sr-only">ถูกใจ</span>
            </span>
            <span className="flex items-center gap-1" title="อยู่ในทริปของชุมชน">
              <Route aria-hidden className="size-3.5" />
              <span className="tabular">{formatCount(place.tripInclusionsCount)}</span>
              <span className="sr-only">ทริปที่แวะที่นี่</span>
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}

export function PlaceGrid({ places, priorityCount = 0 }: { places: PlaceCardDTO[]; priorityCount?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {places.map((p, i) => (
        <PlaceCard key={p.id} place={p} priority={i < priorityCount} />
      ))}
    </div>
  );
}
