export const PLACE_CATEGORIES = [
  "nature",
  "beach",
  "city",
  "culture",
  "restaurant",
  "cafe",
  "accommodation",
] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

/** Icon keys map 1:1 to lucide-react icon components in apps/web. */
export type CategoryIconKey =
  | "mountain"
  | "waves"
  | "building"
  | "landmark"
  | "utensils"
  | "coffee"
  | "bed";

export interface CategoryMeta {
  code: PlaceCategory;
  labelTh: string;
  labelEn: string;
  descriptionTh: string;
  icon: CategoryIconKey;
  /** Tailwind-friendly accent colour used for chips and placeholder covers. */
  colorHex: string;
  /** Whether this category is a "stop" you visit (vs. eat/sleep) — used by the AI planner. */
  kind: "attraction" | "food" | "stay";
}

export const CATEGORIES: readonly CategoryMeta[] = [
  {
    code: "nature",
    labelTh: "ธรรมชาติ",
    labelEn: "Nature",
    descriptionTh: "ภูเขา ดอย น้ำตก อุทยานแห่งชาติ จุดชมทะเลหมอก",
    icon: "mountain",
    colorHex: "#059669",
    kind: "attraction",
  },
  {
    code: "beach",
    labelTh: "ทะเล & ชายหาด",
    labelEn: "Beaches & Islands",
    descriptionTh: "ชายหาด เกาะ จุดดำน้ำ อ่าว และทะเลแหวก",
    icon: "waves",
    colorHex: "#0284C7",
    kind: "attraction",
  },
  {
    code: "city",
    labelTh: "เมือง & ไลฟ์สไตล์",
    labelEn: "City & Lifestyle",
    descriptionTh: "ตลาด ถนนคนเดิน ย่านชิค จุดชมวิวเมือง",
    icon: "building",
    colorHex: "#7C3AED",
    kind: "attraction",
  },
  {
    code: "culture",
    labelTh: "วัด & วัฒนธรรม",
    labelEn: "Temples & Culture",
    descriptionTh: "วัด โบราณสถาน อุทยานประวัติศาสตร์ พิพิธภัณฑ์",
    icon: "landmark",
    colorHex: "#B45309",
    kind: "attraction",
  },
  {
    code: "restaurant",
    labelTh: "ร้านอาหาร",
    labelEn: "Restaurants",
    descriptionTh: "ร้านอาหารท้องถิ่น ร้านเด็ด ซีฟู้ด สตรีทฟู้ด",
    icon: "utensils",
    colorHex: "#DC2626",
    kind: "food",
  },
  {
    code: "cafe",
    labelTh: "คาเฟ่",
    labelEn: "Cafés",
    descriptionTh: "คาเฟ่วิวสวย ร้านกาแฟสเปเชียลตี้ ร้านขนม",
    icon: "coffee",
    colorHex: "#92400E",
    kind: "food",
  },
  {
    code: "accommodation",
    labelTh: "ที่พัก",
    labelEn: "Stays",
    descriptionTh: "โรงแรม รีสอร์ต โฮมสเตย์ ลานกางเต็นท์",
    icon: "bed",
    colorHex: "#0F766E",
    kind: "stay",
  },
] as const;

export const CATEGORY_BY_CODE: Readonly<Record<PlaceCategory, CategoryMeta>> = Object.fromEntries(
  CATEGORIES.map((c) => [c.code, c]),
) as Record<PlaceCategory, CategoryMeta>;

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === "string" && (PLACE_CATEGORIES as readonly string[]).includes(value);
}

export const ATTRACTION_CATEGORIES: readonly PlaceCategory[] = CATEGORIES.filter(
  (c) => c.kind === "attraction",
).map((c) => c.code);
