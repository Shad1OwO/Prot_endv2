/**
 * Canonical 6-region system for Thailand (official geographic regions, as used by
 * the Royal Society / National Geographical Committee). Every province belongs to
 * exactly one region.
 */
export const REGION_CODES = ["north", "northeast", "central", "east", "west", "south"] as const;
export type RegionCode = (typeof REGION_CODES)[number];

export interface RegionMeta {
  code: RegionCode;
  nameTh: string;
  nameEn: string;
  shortNameTh: string;
  colorHex: string;
  displayOrder: number;
  /** Number of provinces in this region — validated against provinces.ts in tests. */
  provinceCount: number;
  taglineTh: string;
}

export const REGIONS: readonly RegionMeta[] = [
  {
    code: "north",
    nameTh: "ภาคเหนือ",
    nameEn: "Northern Thailand",
    shortNameTh: "เหนือ",
    colorHex: "#10B981",
    displayOrder: 1,
    provinceCount: 9,
    taglineTh: "ดอยสูง ทะเลหมอก คาเฟ่กลางหุบเขา และวัฒนธรรมล้านนา",
  },
  {
    code: "northeast",
    nameTh: "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    nameEn: "Northeastern Thailand (Isan)",
    shortNameTh: "อีสาน",
    colorHex: "#F59E0B",
    displayOrder: 2,
    provinceCount: 20,
    taglineTh: "ปราสาทหิน ริมโขง ภูกระดึง และอาหารอีสานรสแซ่บ",
  },
  {
    code: "central",
    nameTh: "ภาคกลาง",
    nameEn: "Central Thailand",
    shortNameTh: "กลาง",
    colorHex: "#3B82F6",
    displayOrder: 3,
    provinceCount: 22,
    taglineTh: "กรุงเทพฯ เมืองเก่าอยุธยา-สุโขทัย ตลาดน้ำ และลุ่มเจ้าพระยา",
  },
  {
    code: "east",
    nameTh: "ภาคตะวันออก",
    nameEn: "Eastern Thailand",
    shortNameTh: "ตะวันออก",
    colorHex: "#06B6D4",
    displayOrder: 4,
    provinceCount: 7,
    taglineTh: "ทะเลใกล้กรุง เกาะเสม็ด เกาะช้าง และสวนผลไม้จันทบุรี",
  },
  {
    code: "west",
    nameTh: "ภาคตะวันตก",
    nameEn: "Western Thailand",
    shortNameTh: "ตะวันตก",
    colorHex: "#8B5CF6",
    displayOrder: 5,
    provinceCount: 5,
    taglineTh: "ป่าตะวันตก น้ำตกเอราวัณ ชายหาดหัวหิน และเขื่อนกลางขุนเขา",
  },
  {
    code: "south",
    nameTh: "ภาคใต้",
    nameEn: "Southern Thailand",
    shortNameTh: "ใต้",
    colorHex: "#F43F5E",
    displayOrder: 6,
    provinceCount: 14,
    taglineTh: "ทะเลอันดามัน-อ่าวไทย หมู่เกาะ ดำน้ำ และอาหารใต้จัดจ้าน",
  },
] as const;

export const REGION_BY_CODE: Readonly<Record<RegionCode, RegionMeta>> = Object.fromEntries(
  REGIONS.map((r) => [r.code, r]),
) as Record<RegionCode, RegionMeta>;

export function isRegionCode(value: unknown): value is RegionCode {
  return typeof value === "string" && (REGION_CODES as readonly string[]).includes(value);
}
