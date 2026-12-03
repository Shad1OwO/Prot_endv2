import { createElement } from "react";
import { BedDouble, Building2, Coffee, Landmark, Mountain, UtensilsCrossed, Waves, type LucideIcon, type LucideProps } from "lucide-react";
import { CATEGORY_BY_CODE, type CategoryIconKey, type PlaceCategory } from "@tourism/shared";

const ICONS: Record<CategoryIconKey, LucideIcon> = {
  mountain: Mountain,
  waves: Waves,
  building: Building2,
  landmark: Landmark,
  utensils: UtensilsCrossed,
  coffee: Coffee,
  bed: BedDouble,
};

/** Renders the lucide icon mapped to a place category (static lookup, no per-render components). */
export function CategoryIcon({ category, ...props }: { category: PlaceCategory } & LucideProps) {
  return createElement(ICONS[CATEGORY_BY_CODE[category].icon], props);
}
