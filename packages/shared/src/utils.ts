/** Formatting + slug helpers that are safe on both server and browser. */

const thbFormatter = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

export function formatTHB(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "-";
  return `฿${thbFormatter.format(Math.round(amount))}`;
}

export function formatCostRange(min: number, max: number): string {
  if (min <= 0 && max <= 0) return "ฟรี";
  if (min === max || max <= 0) return formatTHB(min);
  if (min <= 0) return `ไม่เกิน ${formatTHB(max)}`;
  return `${formatTHB(min)} – ${formatTHB(max)}`;
}

export function formatDuration(days: number, nights: number): string {
  if (nights <= 0) return days <= 1 ? "One Day Trip" : `${days} วัน`;
  return `${days} วัน ${nights} คืน`;
}

/**
 * URL slug from a (possibly Thai) title. Latin characters are kept; Thai titles
 * fall back to a short random suffix so slugs are always ASCII and unique.
 */
export function slugify(input: string, suffix?: string, fallbackPrefix = "trip"): string {
  const base = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const tail = suffix ?? Math.random().toString(36).slice(2, 8);
  return base ? `${base}-${tail}` : `${fallbackPrefix}-${tail}`;
}

/** Haversine distance in km — used client-side and by the heuristic planner. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
