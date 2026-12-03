import type { PlaceCategory } from "./categories";
import { PROVINCES, type ProvinceMeta } from "./provinces";

/**
 * Natural Thai/English phrases mapped to a category boost + tag expansion.
 * Thai is written without spaces, so matching is substring-based (longest first).
 */
export interface SynonymGroup {
  category: PlaceCategory;
  terms: readonly string[];
  /** Tags added to the tag-overlap clause when any term matches. */
  tags: readonly string[];
}

export const SEARCH_SYNONYMS: readonly SynonymGroup[] = [
  {
    category: "beach",
    terms: ["ทะเล", "ชายหาด", "หาด", "เกาะ", "ดำน้ำ", "beach", "island", "snorkel", "sea"],
    tags: ["ทะเล", "ชายหาด", "เกาะ", "ดำน้ำ"],
  },
  {
    category: "nature",
    terms: ["ภูเขา", "ดอย", "น้ำตก", "อุทยาน", "เดินป่า", "กางเต็นท์", "หมอก", "ทะเลหมอก", "mountain", "waterfall", "hiking", "national park"],
    tags: ["ภูเขา", "ดอย", "น้ำตก", "อุทยาน", "เดินป่า", "กางเต็นท์", "ทะเลหมอก"],
  },
  {
    category: "culture",
    terms: ["วัด", "ไหว้พระ", "เมืองเก่า", "โบราณสถาน", "พิพิธภัณฑ์", "ปราสาท", "temple", "museum", "historical"],
    tags: ["วัด", "ไหว้พระ", "โบราณสถาน", "ประวัติศาสตร์", "พิพิธภัณฑ์"],
  },
  {
    category: "restaurant",
    terms: ["ร้านอาหาร", "ของกิน", "ร้านเด็ด", "ซีฟู้ด", "สตรีทฟู้ด", "ร้านข้าว", "อาหาร", "กินอะไร", "restaurant", "food", "seafood", "street food"],
    tags: ["อาหารท้องถิ่น", "ซีฟู้ด", "สตรีทฟู้ด", "ร้านเด็ด"],
  },
  {
    category: "cafe",
    terms: ["คาเฟ่", "กาแฟ", "ร้านขนม", "จุดเช็กอิน", "เช็กอิน", "cafe", "café", "coffee"],
    tags: ["คาเฟ่", "กาแฟ", "วิวสวย", "จุดเช็กอิน"],
  },
  {
    category: "accommodation",
    terms: ["ที่พัก", "โรงแรม", "รีสอร์ต", "รีสอร์ท", "โฮมสเตย์", "แคมป์", "hotel", "resort", "homestay", "hostel"],
    tags: ["ที่พัก", "โรงแรม", "รีสอร์ต", "โฮมสเตย์"],
  },
  {
    category: "city",
    terms: ["ตลาด", "ถนนคนเดิน", "ช้อปปิ้ง", "ไนท์มาร์เก็ต", "ย่าน", "market", "walking street", "shopping"],
    tags: ["ตลาด", "ถนนคนเดิน", "ช้อปปิ้ง", "ไลฟ์สไตล์"],
  },
] as const;

export interface AnalyzedQuery {
  /** Trimmed, whitespace-collapsed, lower-cased query (Thai is unaffected by lowercasing). */
  normalized: string;
  /** Categories whose synonyms appeared in the query, in order of first match. */
  categories: PlaceCategory[];
  /** Tags to OR-match against `places.tags`. */
  tags: string[];
  /** Provinces mentioned by Thai name, English name or alias (e.g. "คาเฟ่เชียงใหม่"). */
  provinces: ProvinceMeta[];
  /**
   * What is left after stripping recognised synonyms and province names — used for
   * trigram / ILIKE matching on place names. Falls back to `normalized` if empty.
   */
  freeText: string;
}

interface Matcher {
  term: string;
  apply: (acc: AnalyzedQuery) => void;
}

function buildMatchers(): Matcher[] {
  const matchers: Matcher[] = [];
  for (const group of SEARCH_SYNONYMS) {
    for (const term of group.terms) {
      matchers.push({
        term: term.toLowerCase(),
        apply: (acc) => {
          if (!acc.categories.includes(group.category)) acc.categories.push(group.category);
          for (const tag of group.tags) if (!acc.tags.includes(tag)) acc.tags.push(tag);
        },
      });
    }
  }
  for (const province of PROVINCES) {
    const names = [province.nameTh, province.nameEn, ...province.aliases];
    for (const name of names) {
      // Very short aliases ("กาญ") still help, but single characters would be noise.
      if (name.length < 2) continue;
      matchers.push({
        term: name.toLowerCase(),
        apply: (acc) => {
          if (!acc.provinces.some((p) => p.slug === province.slug)) acc.provinces.push(province);
        },
      });
    }
  }
  // Longest first so "ทะเลหมอก" (nature) wins over "ทะเล" (beach).
  return matchers.sort((a, b) => b.term.length - a.term.length);
}

let cachedMatchers: Matcher[] | null = null;

/**
 * Parse a free-form search string. Works with a single word ("ชายหาด") or a
 * phrase without spaces ("คาเฟ่เชียงใหม่") — no minimum keyword count.
 */
export function analyzeSearchQuery(raw: string): AnalyzedQuery {
  const normalized = raw.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  const acc: AnalyzedQuery = { normalized, categories: [], tags: [], provinces: [], freeText: "" };
  if (!normalized) return acc;

  cachedMatchers ??= buildMatchers();
  let remaining = normalized;
  for (const matcher of cachedMatchers) {
    if (remaining.includes(matcher.term)) {
      matcher.apply(acc);
      remaining = remaining.split(matcher.term).join(" ");
    }
  }
  acc.freeText = remaining.replace(/\s+/g, " ").trim();
  return acc;
}

/** Helper text shown under the search box. */
export const SEARCH_HELPER_TEXT_TH =
  'พิมพ์คำเดียวก็ค้นได้ เช่น "ชายหาด", "คาเฟ่เชียงใหม่", "น้ำตก", "ร้านอาหารภูเก็ต"';

export const SEARCH_EXAMPLES_TH = ["ชายหาด", "คาเฟ่เชียงใหม่", "น้ำตก", "วัดอยุธยา", "ซีฟู้ดระยอง", "ภูกระดึง"] as const;
