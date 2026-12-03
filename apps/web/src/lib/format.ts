export { formatCostRange, formatDuration, formatTHB } from "@tourism/shared";

const numberFormatter = new Intl.NumberFormat("th-TH");
const dateFormatter = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric" });

export function formatCount(value: number): string {
  return numberFormatter.format(value);
}

export function formatDistance(km: number | null): string | null {
  if (km === null) return null;
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} ม.`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} กม.`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "-";
  return dateFormatter.format(new Date(iso));
}
