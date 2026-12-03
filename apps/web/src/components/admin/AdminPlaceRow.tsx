import Link from "next/link";
import type { AdminPlaceRowDTO, PlaceStatus } from "@tourism/shared";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { CoverImage } from "@/components/ui/CoverImage";
import { cn } from "@/lib/cn";
import { formatCostRange, formatDate } from "@/lib/format";
import { PlaceModerationActions } from "./PlaceModerationActions";

const STATUS_LABEL: Record<PlaceStatus, string> = { approved: "อนุมัติแล้ว", pending: "รอตรวจ", rejected: "ไม่อนุมัติ" };
const STATUS_STYLE: Record<PlaceStatus, string> = {
  approved: "bg-ok-soft text-ok",
  pending: "bg-marigold-soft text-marigold-deep",
  rejected: "bg-danger-soft text-danger",
};

export function StatusBadge({ status }: { status: PlaceStatus }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLE[status])}>{STATUS_LABEL[status]}</span>;
}

/** One moderation row: enough context (description, coordinates, submitter) to decide without leaving the page. */
export function AdminPlaceRow({ place, allowDelete = false, editHref }: { place: AdminPlaceRowDTO; allowDelete?: boolean; editHref?: string }) {
  return (
    <li className="grid gap-4 rounded-2xl border border-line bg-surface p-4 md:grid-cols-[7rem_1fr_15rem]">
      <CoverImage
        url={place.coverImageUrl}
        alt={place.nameTh}
        category={place.category}
        regionCode={place.regionCode}
        sizes="112px"
        className="aspect-[4/3] w-full rounded-xl md:w-28"
      />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={place.status} />
          <CategoryChip category={place.category} />
        </div>
        <p className="mt-1.5 font-medium">
          <Link href={`/places/${place.slug}`} className="hover:underline">
            {place.nameTh}
          </Link>
          {place.nameEn ? <span className="ml-2 text-sm text-muted">{place.nameEn}</span> : null}
        </p>
        <p className="text-sm text-muted">
          {place.districtName}, {place.provinceNameTh}
          <span className="tabular ml-2 text-xs">
            ({place.latitude.toFixed(4)}, {place.longitude.toFixed(4)})
          </span>
        </p>
        <p className="mt-1.5 line-clamp-2 text-sm">{place.descriptionTh}</p>
        <p className="mt-1.5 text-xs text-muted">
          <span className="tabular text-marigold-deep">{formatCostRange(place.estimatedCostMin, place.estimatedCostMax)}</span>
          {" — "}
          {place.submittedBy ? `เสนอโดย ${place.submittedBy.name} (${place.submittedBy.email})` : "ข้อมูลตั้งต้นของระบบ"} เมื่อ {formatDate(place.createdAt)}
        </p>
      </div>
      <div className="flex flex-col gap-2 md:items-end">
        <PlaceModerationActions placeId={place.id} status={place.status} allowDelete={allowDelete} />
        {editHref ? (
          <Link href={editHref} scroll={false} className="text-xs font-medium underline underline-offset-4">
            แก้ไขรายละเอียด
          </Link>
        ) : null}
      </div>
    </li>
  );
}
