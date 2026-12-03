// Client-only: imported from client components (it takes callback props).
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { PROVINCES, PROVINCE_BY_SLUG, REGION_BY_CODE, type ProvinceMeta, type RegionCode } from "@tourism/shared";
import { cn } from "@/lib/cn";

function matches(p: ProvinceMeta, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return (
    p.nameTh.includes(q) ||
    p.nameEn.toLowerCase().includes(needle) ||
    p.slug.includes(needle) ||
    p.aliases.some((a) => a.toLowerCase().includes(needle))
  );
}

const SORTED = [...PROVINCES].sort((a, b) => a.nameTh.localeCompare(b.nameTh, "th"));

/**
 * Accessible type-ahead province picker (Thai, English and common aliases such as
 * "โคราช" or "กทม"). Used by the map on mobile, the location bar and the forms.
 */
export function ProvinceCombobox({
  value,
  onChange,
  label,
  placeholder = "พิมพ์ชื่อจังหวัด เช่น เชียงใหม่",
  region,
  autoFocus = false,
  hideLabel = false,
  className,
}: {
  value: string | null;
  onChange: (slug: string) => void;
  label: string;
  placeholder?: string;
  region?: RegionCode | null;
  autoFocus?: boolean;
  hideLabel?: boolean;
  className?: string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const selected = value ? PROVINCE_BY_SLUG.get(value) : undefined;
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const query = text ?? "";
  const options = useMemo(
    () => SORTED.filter((p) => (!region || p.regionCode === region) && matches(p, query.trim())).slice(0, 80),
    [query, region],
  );

  function choose(p: ProvinceMeta) {
    onChange(p.slug);
    setText(null);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      const p = options[active];
      if (open && p) {
        event.preventDefault();
        choose(p);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setText(null);
    }
  }

  const activeOption = open ? options[active] : undefined;

  return (
    <div className={cn("relative", className)}>
      <label htmlFor={id} className={cn("mb-1.5 block text-sm font-medium", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${listId}-${activeOption.slug}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          value={text ?? selected?.nameTh ?? ""}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={(e) => {
            e.currentTarget.select();
            setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            setText(null);
          }}
          onKeyDown={onKeyDown}
          className="h-11 w-full rounded-xl border border-line bg-surface pl-3 pr-10 text-sm placeholder:text-muted/80 focus:border-ink focus:outline-none"
        />
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      </div>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lift"
        >
          {options.length === 0 ? (
            <li role="presentation" className="px-3 py-2 text-sm text-muted">
              ไม่พบจังหวัดที่ตรงกับ &ldquo;{query}&rdquo;
            </li>
          ) : (
            options.map((p, i) => (
              <li
                key={p.slug}
                id={`${listId}-${p.slug}`}
                role="option"
                aria-selected={p.slug === value}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(p)}
                onPointerEnter={() => setActive(i)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm",
                  i === active ? "bg-mist-deep" : "",
                )}
              >
                <span>
                  {p.nameTh} <span className="text-xs text-muted">{p.nameEn}</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: REGION_BY_CODE[p.regionCode].colorHex }} />
                  {REGION_BY_CODE[p.regionCode].shortNameTh}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
