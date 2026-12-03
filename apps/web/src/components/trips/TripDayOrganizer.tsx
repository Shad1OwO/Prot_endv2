// Client-only: used by TripEditor (takes callback props).
import { useEffect, useId, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical, LoaderCircle, Plus, Search, X } from "lucide-react";
import { CATEGORY_BY_CODE, type PlaceCardDTO } from "@tourism/shared";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { browserApi } from "@/lib/api.client";
import { cn } from "@/lib/cn";
import { formatCostRange } from "@/lib/format";

export interface EditorStop {
  key: string;
  place: PlaceCardDTO;
  visitNote: string;
  spentAmount: number | null;
}

/** days[i] is the ordered list of stops on day i + 1. */
export type EditorDays = EditorStop[][];

interface DragSource {
  day: number;
  index: number;
}

function move(days: EditorDays, from: DragSource, toDay: number, toIndex: number): EditorDays {
  const next = days.map((d) => [...d]);
  const [stop] = next[from.day]?.splice(from.index, 1) ?? [];
  if (!stop) return days;
  const target = next[toDay];
  if (!target) return days;
  const adjusted = from.day === toDay && from.index < toIndex ? toIndex - 1 : toIndex;
  target.splice(Math.max(0, Math.min(adjusted, target.length)), 0, stop);
  return next;
}

/**
 * Day-by-day organiser. Drag stops between days on desktop; on touch screens and for
 * keyboard users every stop has move-up/down and "move to day" controls.
 */
export function TripDayOrganizer({
  days,
  onChange,
  provinceSlug,
  disabled = false,
}: {
  days: EditorDays;
  onChange: (days: EditorDays) => void;
  provinceSlug: string;
  disabled?: boolean;
}) {
  const [drag, setDrag] = useState<DragSource | null>(null);
  const [dropTarget, setDropTarget] = useState<{ day: number; index: number } | null>(null);
  const [addingDay, setAddingDay] = useState<number | null>(null);

  function update(day: number, index: number, patch: Partial<EditorStop>) {
    onChange(days.map((d, di) => (di === day ? d.map((s, si) => (si === index ? { ...s, ...patch } : s)) : d)));
  }

  function remove(day: number, index: number) {
    onChange(days.map((d, di) => (di === day ? d.filter((_, si) => si !== index) : d)));
  }

  function onDrop(event: DragEvent, day: number, index: number) {
    event.preventDefault();
    if (drag) onChange(move(days, drag, day, index));
    setDrag(null);
    setDropTarget(null);
  }

  function addPlace(day: number, place: PlaceCardDTO) {
    onChange(days.map((d, di) => (di === day ? [...d, { key: crypto.randomUUID(), place, visitNote: "", spentAmount: null }] : d)));
  }

  return (
    <ol className="space-y-6">
      {days.map((stops, day) => (
        <li
          key={day}
          className={cn("rounded-panel border bg-surface p-4", dropTarget?.day === day && drag ? "border-ink" : "border-line")}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            if (dropTarget?.day !== day) setDropTarget({ day, index: stops.length });
          }}
          onDrop={(e) => onDrop(e, day, dropTarget?.day === day ? dropTarget.index : stops.length)}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
              <span className="tabular rounded-md bg-ink px-2 py-0.5 text-sm text-white">วันที่ {day + 1}</span>
              <span className="text-sm font-normal text-muted">{stops.length} จุดแวะ</span>
            </h3>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setAddingDay(addingDay === day ? null : day)}
              aria-expanded={addingDay === day}
              className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm hover:border-ink/30 disabled:opacity-50"
            >
              <Plus aria-hidden className="size-4" />
              เพิ่มสถานที่
            </button>
          </div>

          {addingDay === day ? (
            <PlacePicker
              provinceSlug={provinceSlug}
              excludeIds={new Set(stops.map((s) => s.place.id))}
              onPick={(p) => addPlace(day, p)}
              onClose={() => setAddingDay(null)}
            />
          ) : null}

          {stops.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
              {drag ? "วางที่นี่เพื่อย้ายมาวันนี้" : "ยังไม่มีจุดแวะ กด “เพิ่มสถานที่” หรือลากจากวันอื่นมาวาง"}
            </p>
          ) : (
            <ul className="space-y-2">
              {stops.map((stop, index) => (
                <li
                  key={stop.key}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", stop.key);
                    setDrag({ day, index });
                  }}
                  onDragEnd={() => {
                    setDrag(null);
                    setDropTarget(null);
                  }}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const after = e.clientY > rect.top + rect.height / 2;
                    const index2 = after ? index + 1 : index;
                    if (dropTarget?.day !== day || dropTarget.index !== index2) setDropTarget({ day, index: index2 });
                  }}
                  onDrop={(e) => {
                    e.stopPropagation();
                    onDrop(e, day, dropTarget?.day === day ? dropTarget.index : index);
                  }}
                  className={cn(
                    "rounded-2xl border border-line bg-mist/50 p-3",
                    drag?.day === day && drag.index === index && "opacity-40",
                    dropTarget?.day === day && dropTarget.index === index && drag && "border-t-4 border-t-ink",
                    dropTarget?.day === day && dropTarget.index === index + 1 && index === stops.length - 1 && drag && "border-b-4 border-b-ink",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <GripVertical aria-hidden className="mt-1 hidden size-4 shrink-0 cursor-grab text-muted sm:block" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug">{stop.place.nameTh}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <CategoryChip category={stop.place.category} />
                        <span>{stop.place.provinceNameTh}</span>
                        <span className="tabular">{formatCostRange(stop.place.estimatedCostMin, stop.place.estimatedCostMax)}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton label={`เลื่อน ${stop.place.nameTh} ขึ้น`} disabled={disabled || (index === 0 && day === 0)} onClick={() => onChange(index === 0 ? move(days, { day, index }, day - 1, days[day - 1]?.length ?? 0) : move(days, { day, index }, day, index - 1))}>
                        <ArrowUp className="size-4" />
                      </IconButton>
                      <IconButton
                        label={`เลื่อน ${stop.place.nameTh} ลง`}
                        disabled={disabled || (index === stops.length - 1 && day === days.length - 1)}
                        onClick={() => onChange(index === stops.length - 1 ? move(days, { day, index }, day + 1, 0) : move(days, { day, index }, day, index + 2))}
                      >
                        <ArrowDown className="size-4" />
                      </IconButton>
                      <IconButton label={`ลบ ${stop.place.nameTh} ออกจากทริป`} disabled={disabled} onClick={() => remove(day, index)}>
                        <X className="size-4" />
                      </IconButton>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_9rem_8rem]">
                    <label className="block">
                      <span className="sr-only">บันทึกสำหรับ {stop.place.nameTh}</span>
                      <input
                        value={stop.visitNote}
                        disabled={disabled}
                        maxLength={1000}
                        onChange={(e) => update(day, index, { visitNote: e.target.value })}
                        placeholder="บันทึกสั้น ๆ เช่น ไปถึง 06:00 ทันทะเลหมอก"
                        className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">ยอดจ่ายจริงที่ {stop.place.nameTh} (บาท)</span>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        disabled={disabled}
                        value={stop.spentAmount ?? ""}
                        onChange={(e) => update(day, index, { spentAmount: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))) })}
                        placeholder="จ่ายจริง ฿"
                        className="tabular h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">ย้าย {stop.place.nameTh} ไปวันอื่น</span>
                      <select
                        value={day}
                        disabled={disabled}
                        onChange={(e) => {
                          const to = Number(e.target.value);
                          onChange(move(days, { day, index }, to, days[to]?.length ?? 0));
                        }}
                        className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm"
                      >
                        {days.map((_, d) => (
                          <option key={d} value={d}>
                            วันที่ {d + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink disabled:opacity-30">
      {children}
    </button>
  );
}

/** Instant place search scoped to the trip's province first; falls back to nationwide. */
function PlacePicker({
  provinceSlug,
  excludeIds,
  onPick,
  onClose,
}: {
  provinceSlug: string;
  excludeIds: Set<string>;
  onPick: (place: PlaceCardDTO) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"province" | "all">("province");
  const [results, setResults] = useState<{ key: string; items: PlaceCardDTO[] } | null>(null);
  const q = query.trim();
  const requestKey = `${scope}|${q}`;
  const loading = results?.key !== requestKey;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const slug = scope === "province" ? provinceSlug : undefined;
      if (q) {
        const { data } = await browserApi.api.v1.search.get({ query: { q, provinceSlug: slug, limit: 20 }, fetch: { signal: controller.signal } });
        if (!controller.signal.aborted) setResults({ key: requestKey, items: data?.places ?? [] });
      } else {
        const { data } = await browserApi.api.v1.places.get({ query: { provinceSlug: slug, sort: "popular", limit: 20, page: 1 }, fetch: { signal: controller.signal } });
        if (!controller.signal.aborted) setResults({ key: requestKey, items: data?.items ?? [] });
      }
    }, q ? 200 : 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [q, scope, provinceSlug, requestKey]);

  const items = (results?.items ?? []).filter((p) => !excludeIds.has(p.id));

  return (
    <div className="mb-4 rounded-2xl border border-line bg-mist/60 p-3">
      <div className="flex gap-2">
        <label htmlFor={id} className="sr-only">
          ค้นหาสถานที่เพื่อเพิ่ม
        </label>
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            id={id}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาชื่อสถานที่ หมวด หรือแท็ก"
            className="h-10 w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-sm"
          />
        </div>
        <select value={scope} onChange={(e) => setScope(e.target.value === "all" ? "all" : "province")} className="h-10 rounded-xl border border-line bg-surface px-2 text-sm" aria-label="ขอบเขตการค้นหา">
          <option value="province">ในจังหวัดนี้</option>
          <option value="all">ทั่วประเทศ</option>
        </select>
        <button type="button" onClick={onClose} className="rounded-xl px-2 text-muted hover:bg-surface" aria-label="ปิดการค้นหา">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto" aria-busy={loading}>
        {loading ? (
          <li className="flex items-center gap-2 px-2 py-3 text-sm text-muted">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            กำลังค้นหา...
          </li>
        ) : items.length === 0 ? (
          <li className="px-2 py-3 text-sm text-muted">ไม่พบสถานที่ ลองค้นหาทั่วประเทศหรือใช้คำอื่น</li>
        ) : (
          items.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p)} className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-surface">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.nameTh}</span>
                  <span className="block text-xs text-muted">
                    {CATEGORY_BY_CODE[p.category].labelTh} ใน{p.provinceNameTh}
                  </span>
                </span>
                <Plus aria-hidden className="size-4 shrink-0 text-muted" />
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
