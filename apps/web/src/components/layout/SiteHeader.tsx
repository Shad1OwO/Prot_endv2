import { Suspense } from "react";
import Link from "next/link";
import { getViewer } from "@/lib/api.server";
import { HeaderSearch } from "./HeaderSearch";
import { NavLinks, NavLinksFallback } from "./NavLinks";
import { GuestLogin, UserMenuClient } from "./UserMenuClient";

async function UserMenu() {
  const user = await getViewer().catch(() => null);
  return user ? <UserMenuClient user={user} /> : <GuestLogin />;
}

export function BrandMark() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="เที่ยวกัน หน้าแรก">
      <svg viewBox="0 0 32 32" aria-hidden className="size-8">
        <rect width="32" height="32" rx="10" className="fill-ink" />
        <path d="M8 21c3-6 6-9 8-9s4 4 8 4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="22.5" cy="10.5" r="2.5" fill="#E3A21A" />
      </svg>
      <span className="hidden font-display text-lg font-bold sm:inline">เที่ยวกัน</span>
    </Link>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-mist/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-4">
        <BrandMark />
        <Suspense fallback={<NavLinksFallback />}>
          <NavLinks />
        </Suspense>
        <HeaderSearch className="min-w-0 flex-1" />
        <Suspense fallback={<div aria-hidden className="size-10 rounded-full bg-mist-deep" />}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}
