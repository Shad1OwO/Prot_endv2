import { Compass, House, Route, Sparkles, UserRound, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "หน้าแรก", shortLabel: "หน้าแรก", icon: House },
  { href: "/explore", label: "สำรวจสถานที่", shortLabel: "สำรวจ", icon: Compass },
  { href: "/trips", label: "ทริปชุมชน", shortLabel: "ทริป", icon: Route },
  { href: "/ai-planner", label: "วางแผนด้วย AI", shortLabel: "AI", icon: Sparkles },
  { href: "/my-trips", label: "ทริปของฉัน", shortLabel: "ของฉัน", icon: UserRound },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
