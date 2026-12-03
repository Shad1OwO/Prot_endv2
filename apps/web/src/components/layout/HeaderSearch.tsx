"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Search } from "lucide-react";
import { CATEGORY_BY_CODE, type SearchResultDTO } from "@tourism/shared";
import { browserApi } from "@/lib/api.client";
import { cn } from "@/lib/cn";

interface Suggestion {
  key: string;
  href: string;
  title: string;
  meta: string;
}

function toSuggestions(result: SearchResultDTO): Suggestion[] {
  const places = result.places.slice(0, 5).map((p) => ({
    key: `p-${p.id}`,
    href: `/places/${p.slug}`,
    title: p.nameTh,
    meta: `${CATEGORY_BY_CODE[p.category].labelTh} ใน${p.provinceNameTh}`,
  }));
  const trips = result.trips.slice(0, 3).map((t) => ({
    key: `t-${t.id}`,
    href: `/trips/${t.slug}`,
    title: t.title,
    meta: `ทริป ${t.primaryProvince.nameTh}`,
  }));
  return [...places, ...trips];
}

/** Instant Thai/English search: debounced suggestions, Enter opens the full results page. */
export function HeaderSearch({ className }: { className?: string }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [composing, setComposing] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const trimmed = query.trim();

  useEffect(() => {
    if (composing || trimmed.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const { data } = await browserApi.api.v1.search.get({
        query: { q: trimmed, limit: 8 },
        fetch: { signal: controller.signal },
      });
      if (controller.signal.aborted) return;
      setItems(data ? toSuggestions(data) : []);
      setActive(-1);
      setLoading(false);
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [trimmed, composing]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (boxRef.current && event.target instanceof Node && !boxRef.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = active >= 0 ? items[active] : undefined;
    setOpen(false);
    if (chosen) router.push(chosen.href);
    else if (trimmed) router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const visibleItems = trimmed.length > 0 ? items : [];
  const showList = open && trimmed.length > 0;

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <form role="search" onSubmit={submit}>
        <label htmlFor={`${listId}-input`} className="sr-only">
          ค้นหาสถานที่หรือทริป
        </label>
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          placeholder="ค้นหา เช่น คาเฟ่ เชียงใหม่, beach phuket"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-10 w-full rounded-full border border-line bg-surface pl-9 pr-9 text-sm placeholder:text-muted/80 focus:border-ink focus:outline-none"
        />
        {loading && showList ? (
          <LoaderCircle aria-hidden className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />
        ) : null}
      </form>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="ผลการค้นหาแบบทันที"
          className="absolute inset-x-0 top-12 z-50 max-h-96 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-lift"
        >
          {visibleItems.length === 0 && !loading ? (
            <li role="presentation" className="px-3 py-2 text-sm text-muted">
              ไม่พบผลลัพธ์ทันที กด Enter เพื่อค้นหาแบบเต็ม
            </li>
          ) : null}
          {visibleItems.map((item, i) => (
            <li
              key={item.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn("cursor-pointer rounded-xl px-3 py-2", i === active ? "bg-mist-deep" : "hover:bg-mist")}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                router.push(item.href);
              }}
            >
              <span className="block text-sm font-medium">{item.title}</span>
              <span className="block text-xs text-muted">{item.meta}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
