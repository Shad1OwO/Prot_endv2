"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, MapPinPlus, Route, ShieldCheck, UserRound } from "lucide-react";
import type { UserDTO } from "@tourism/shared";
import { browserApi } from "@/lib/api.client";

function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

export function UserMenuClient({ user }: { user: UserDTO }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (ref.current && event.target instanceof Node && !ref.current.contains(event.target)) setOpen(false);
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function logout() {
    setBusy(true);
    await browserApi.api.auth.logout.post();
    setBusy(false);
    setOpen(false);
    router.push("/");
    router.refresh();
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex size-10 items-center justify-center overflow-hidden rounded-full border border-line bg-surface font-display font-semibold"
      >
        {user.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google avatar hosts vary; tiny image, no optimisation needed.
          <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          <span aria-hidden>{initials(user.name)}</span>
        )}
        <span className="sr-only">เมนูบัญชีของ {user.name}</span>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-line bg-surface p-2 shadow-lift">
          <div className="border-b border-line px-3 pb-2 pt-1">
            <p className="truncate font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            {user.isBanned ? (
              <p className="mt-1 rounded-md bg-danger-soft px-2 py-1 text-xs text-danger">บัญชีนี้ถูกระงับการใช้งาน</p>
            ) : null}
          </div>
          <MenuLink href="/my-trips" icon={<Route className="size-4" />} onPick={() => setOpen(false)}>
            ทริปของฉัน
          </MenuLink>
          <MenuLink href="/places/new" icon={<MapPinPlus className="size-4" />} onPick={() => setOpen(false)}>
            เสนอสถานที่ใหม่
          </MenuLink>
          {user.role === "admin" ? (
            <MenuLink href="/admin" icon={<ShieldCheck className="size-4" />} onPick={() => setOpen(false)}>
              ระบบผู้ดูแล
            </MenuLink>
          ) : null}
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={logout}
            className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft disabled:opacity-60"
          >
            <LogOut aria-hidden className="size-4" />
            {busy ? "กำลังออกจากระบบ..." : "ออกจากระบบ"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({ href, icon, onPick, children }: { href: string; icon: React.ReactNode; onPick: () => void; children: React.ReactNode }) {
  return (
    <Link role="menuitem" href={href} onClick={onPick} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-mist">
      <span aria-hidden className="text-muted">
        {icon}
      </span>
      {children}
    </Link>
  );
}

export function GuestLogin() {
  return (
    <Link
      href="/login"
      className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-4 text-sm font-medium text-white hover:bg-ink-soft"
    >
      <UserRound aria-hidden className="size-4" />
      เข้าสู่ระบบ
    </Link>
  );
}
