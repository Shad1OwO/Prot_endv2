import { CATEGORY_BY_CODE, REGION_BY_CODE, type PlaceCategory, type RegionCode } from "@tourism/shared";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";

/** Placeholder cover drawn from the place's category + region — used when no clean photo exists. */
export function CategoryCover({
  category,
  regionCode,
  className,
}: {
  category: PlaceCategory;
  regionCode: RegionCode;
  className?: string;
}) {
  const region = REGION_BY_CODE[regionCode];
  return (
    <div
      aria-hidden
      className={cn("contour relative flex items-end overflow-hidden", className)}
      style={{ backgroundColor: region.colorHex }}
    >
      <div className="absolute inset-0 bg-linear-to-t from-ink/45 to-transparent" />
      <CategoryIcon category={category} className="absolute -right-3 -top-3 size-28 text-white/25" strokeWidth={1.25} />
      <span className="relative m-3 text-xs font-medium text-white/90">{CATEGORY_BY_CODE[category].labelTh}</span>
    </div>
  );
}
