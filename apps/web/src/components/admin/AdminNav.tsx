"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/admin", label: "ภาพรวม" },
  { href: "/admin/places", label: "สถานที่" },
  { href: "/admin/trips", label: "ทริป" },
  { href: "/admin/users", label: "ผู้ใช้" },
] as const;

function Links({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="เมนูผู้ดูแล" className="scrollbar-none flex max-w-full overflow-x-auto rounded-full border border-line bg-surface p-1">
      {LINKS.map((l) => {
        const active = pathname !== null && (l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium", active ? "bg-ink text-white" : "text-ink-soft hover:bg-mist")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminNav() {
  return <Links pathname={usePathname()} />;
}

export function AdminNavFallback() {
  return <Links pathname={null} />;
}
