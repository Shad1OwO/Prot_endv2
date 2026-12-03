import { PROVINCE_SHAPES } from "@tourism/shared/map";
import { cn } from "@/lib/cn";

/** Static outline of one province from the generated map data (server component, no JS). */
export function ProvinceSilhouette({ isoCode, color, className }: { isoCode: string; color: string; className?: string }) {
  const shape = PROVINCE_SHAPES[isoCode];
  if (!shape) return null;
  const [x, y, w, h] = shape.bbox;
  const pad = Math.max(w, h) * 0.08;
  return (
    <svg viewBox={`${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`} aria-hidden className={cn("overflow-visible", className)}>
      <path d={shape.d} fill={color} fillOpacity={0.85} stroke="#FFFFFF" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
