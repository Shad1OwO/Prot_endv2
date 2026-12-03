"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { LoaderCircle, Plus } from "lucide-react";
import type { TripItemInput, TripLogCardDTO } from "@tourism/shared";
import { browserApi, errorMessage } from "@/lib/api.client";

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "done"; tripId: string; tripTitle: string } | { kind: "error"; message: string };

/** Appends a place to one of the member's trips (on a chosen day) via PUT /trips/:id/items. */
export function AddToTripButton({ placeId, placeName }: { placeId: string; placeName: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [trips, setTrips] = useState<TripLogCardDTO[] | null>(null);
  const [tripId, setTripId] = useState("");
  const [day, setDay] = useState(1);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || trips !== null) return;
    let cancelled = false;
    browserApi.api.v1["my-trips"].get({ query: {} }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) {
        setStatus({ kind: "error", message: errorMessage(error, "โหลดรายการทริปไม่สำเร็จ") });
        setTrips([]);
        return;
      }
      setTrips(data.items);
      const first = data.items[0];
      if (first) setTripId(first.id);
    });
    return () => {
      cancelled = true;
    };
  }, [open, trips]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (boxRef.current && event.target instanceof Node && !boxRef.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const selected = trips?.find((t) => t.id === tripId);
  const dayCount = selected?.daysCount ?? 1;

  async function add() {
    if (!selected) return;
    setStatus({ kind: "saving" });
    const { data: trip, error } = await browserApi.api.v1.trips({ ref: selected.id }).get();
    if (error || !trip) {
      setStatus({ kind: "error", message: errorMessage(error, "โหลดทริปไม่สำเร็จ") });
      return;
    }
    if (trip.items.some((i) => i.placeId === placeId && i.dayNumber === day)) {
      setStatus({ kind: "error", message: `${placeName} อยู่ในวันที่ ${day} ของทริปนี้แล้ว` });
      return;
    }
    const sameDay = trip.items.filter((i) => i.dayNumber === day);
    const items: TripItemInput[] = [
      ...trip.items.map((i) => ({
        placeId: i.placeId,
        dayNumber: i.dayNumber,
        sortOrder: i.sortOrder,
        visitNote: i.visitNote,
        spentAmount: i.spentAmount,
      })),
      { placeId, dayNumber: day, sortOrder: sameDay.length === 0 ? 0 : Math.max(...sameDay.map((i) => i.sortOrder)) + 1, visitNote: null, spentAmount: null },
    ];
    const saved = await browserApi.api.v1.trips({ ref: selected.id }).items.put({ items });
    if (saved.error) {
      setStatus({ kind: "error", message: errorMessage(saved.error, "เพิ่มลงทริปไม่สำเร็จ") });
      return;
    }
    setStatus({ kind: "done", tripId: selected.id, tripTitle: selected.title });
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => {
          setOpen((v) => !v);
          if (status.kind !== "saving") setStatus({ kind: "idle" });
        }}
        className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-soft"
      >
        <Plus aria-hidden className="size-4" />
        เพิ่มลงทริป
      </button>
      {open ? (
        <div id={`${id}-panel`} className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-line bg-surface p-4 shadow-lift">
          {trips === null ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <LoaderCircle aria-hidden className="size-4 animate-spin" />
              กำลังโหลดทริปของคุณ...
            </p>
          ) : trips.length === 0 ? (
            <p className="text-sm">
              ยังไม่มีทริป{" "}
              <Link href="/my-trips" className="font-medium underline underline-offset-4">
                สร้างทริปใหม่
              </Link>
            </p>
          ) : (
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">ทริป</span>
                <select
                  value={tripId}
                  onChange={(e) => {
                    setTripId(e.target.value);
                    setDay(1);
                  }}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm"
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">วันที่</span>
                <select value={day} onChange={(e) => setDay(Number(e.target.value))} className="h-10 w-full rounded-xl border border-line bg-surface px-2 text-sm">
                  {Array.from({ length: dayCount }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      วันที่ {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={add}
                disabled={status.kind === "saving" || !selected}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {status.kind === "saving" ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
                เพิ่ม {placeName}
              </button>
            </div>
          )}
          <div aria-live="polite">
            {status.kind === "done" ? (
              <p className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
                เพิ่มแล้ว{" "}
                <Link href={`/my-trips/${status.tripId}/edit`} className="font-medium underline underline-offset-4">
                  แก้ไข {status.tripTitle}
                </Link>
              </p>
            ) : null}
            {status.kind === "error" ? <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{status.message}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
