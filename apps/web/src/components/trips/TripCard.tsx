import Link from "next/link";
import { Copy, Heart, MapPinned } from "lucide-react";
import { REGION_BY_CODE, type TripLogCardDTO } from "@tourism/shared";
import { isDisplayableImage } from "@/lib/images";
import { formatCount, formatDuration, formatTHB } from "@/lib/format";
import Image from "next/image";

/**
 * A trip log reads like a receipt: duration and total spend first, then the
 * community signals. The cover is optional — the region colour band carries it.
 */
export function TripCard({ trip, href }: { trip: TripLogCardDTO; href?: string }) {
  const region = REGION_BY_CODE[trip.primaryProvince.regionCode];
  const perDay = trip.totalBudget !== null && trip.daysCount > 0 ? Math.round(trip.totalBudget / trip.daysCount) : null;
  const target = href ?? `/trips/${trip.slug}`;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-colors hover:border-ink/30">
      {isDisplayableImage(trip.coverImageUrl) ? (
        <div className="relative aspect-[16/9] w-full bg-mist-deep">
          <Image src={trip.coverImageUrl} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover" />
        </div>
      ) : (
        <div aria-hidden className="contour h-3 w-full" style={{ backgroundColor: region.colorHex }} />
      )}
      <div className="flex flex-1 flex-col p-4">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: region.colorHex }} />
          {trip.primaryProvince.nameTh}
          <span aria-hidden className="text-line">/</span>
          {formatDuration(trip.daysCount, trip.nightsCount)}
        </p>
        <h3 className="mt-1.5 text-lg font-semibold leading-snug">
          <Link href={target} className="after:absolute after:inset-0 group-hover:underline">
            {trip.title}
          </Link>
        </h3>
        <div className="mt-3 rounded-xl border border-dashed border-line bg-mist/60 px-3 py-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-muted">งบที่ใช้จริง</span>
            <span className="tabular font-display text-lg font-semibold text-marigold-deep">{formatTHB(trip.totalBudget)}</span>
          </div>
          {perDay !== null ? <p className="tabular text-right text-xs text-muted">≈ {formatTHB(perDay)} ต่อวัน</p> : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-sm text-muted">
          <span className="truncate">โดย {trip.author.name}</span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="flex items-center gap-1" title="จุดแวะ">
              <MapPinned aria-hidden className="size-3.5" />
              <span className="tabular">{trip.stopsCount}</span>
              <span className="sr-only">จุดแวะ</span>
            </span>
            <span className="flex items-center gap-1" title="ถูกใจ">
              <Heart aria-hidden className="size-3.5" />
              <span className="tabular">{formatCount(trip.likesCount)}</span>
              <span className="sr-only">ถูกใจ</span>
            </span>
            <span className="flex items-center gap-1" title="ถูกคัดลอกไปใช้">
              <Copy aria-hidden className="size-3.5" />
              <span className="tabular">{formatCount(trip.clonesCount)}</span>
              <span className="sr-only">ครั้งที่ถูกคัดลอก</span>
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}

export function TripGrid({ trips }: { trips: TripLogCardDTO[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {trips.map((t) => (
        <TripCard key={t.id} trip={t} />
      ))}
    </div>
  );
}
