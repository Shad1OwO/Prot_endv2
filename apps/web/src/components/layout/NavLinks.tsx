"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { NAV_ITEMS, isActive } from "./nav-items";

const DESKTOP_ITEMS = NAV_ITEMS.filter((i) => i.href !== "/");

function DesktopLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="เมนูหลัก" className="hidden items-center gap-1 lg:flex">
      {DESKTOP_ITEMS.map((item) => {
        const active = pathname !== null && isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-ink text-white" : "text-ink-soft hover:bg-mist-deep",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function NavLinks() {
  return <DesktopLinks pathname={usePathname()} />;
}

/** Prerendered fallback while the pathname is unknown (dynamic routes). */
export function NavLinksFallback() {
  return <DesktopLinks pathname={null} />;
}

function MobileBar({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="เมนูหลักบนมือถือ"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const active = pathname !== null && isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium",
                  active ? "text-ink" : "text-muted",
                )}
              >
                <span className={cn("rounded-full px-3 py-0.5", active && "bg-mist-deep")}>
                  <Icon aria-hidden className="size-5" strokeWidth={active ? 2.25 : 1.75} />
                </span>
                {item.shortLabel}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function MobileNav() {
  return <MobileBar pathname={usePathname()} />;
}

export function MobileNavFallback() {
  return <MobileBar pathname={null} />;
}
