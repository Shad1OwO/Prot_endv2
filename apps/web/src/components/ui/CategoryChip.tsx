import { CATEGORY_BY_CODE, type PlaceCategory } from "@tourism/shared";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";

export function CategoryChip({ category, className }: { category: PlaceCategory; className?: string }) {
  const meta = CATEGORY_BY_CODE[category];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-soft",
        className,
      )}
    >
      <CategoryIcon category={category} aria-hidden className="size-3.5" style={{ color: meta.colorHex }} />
      {meta.labelTh}
    </span>
  );
}
