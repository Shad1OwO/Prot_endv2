// Client-only: rendered by TripEditor.
import { useEffect, useRef } from "react";
import { Check, LoaderCircle, X } from "lucide-react";
import type { BudgetBreakdown } from "@tourism/shared";
import { BudgetBar } from "@/components/ui/BudgetBar";
import { formatDuration, formatTHB } from "@/lib/format";

export interface PublishCheck {
  label: string;
  ok: boolean;
}

/** Final review before a trip goes public: checklist of required fields + the receipt preview. */
export function PublishReviewModal({
  open,
  title,
  daysCount,
  nightsCount,
  stopsCount,
  breakdown,
  total,
  checks,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  daysCount: number;
  nightsCount: number;
  stopsCount: number;
  breakdown: BudgetBreakdown;
  total: number;
  checks: PublishCheck[];
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const ready = checks.every((c) => c.ok);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      aria-labelledby="publish-title"
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-panel border border-line bg-surface p-0 text-ink backdrop:bg-ink/50"
    >
      <div className="max-h-[85dvh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="publish-title" className="text-xl font-semibold">
              ตรวจทานก่อนเผยแพร่
            </h2>
            <p className="mt-1 text-sm text-muted">ทริปจะแสดงในหน้าชุมชน และคนอื่นคัดลอกไปใช้ได้</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full p-1.5 text-muted hover:bg-mist" aria-label="ปิด">
            <X aria-hidden className="size-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-dashed border-line p-4">
          <p className="font-display text-lg font-semibold leading-snug">{title || "ยังไม่มีชื่อทริป"}</p>
          <p className="text-sm text-muted">
            {formatDuration(daysCount, nightsCount)} — {stopsCount} จุดแวะ
          </p>
          <p className="tabular mt-3 font-display text-3xl font-bold text-marigold-deep">{formatTHB(total)}</p>
          {total > 0 ? <BudgetBar breakdown={breakdown} total={total} className="mt-3" /> : null}
        </div>

        <ul className="mt-5 space-y-2" aria-label="รายการที่ต้องครบก่อนเผยแพร่">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2 text-sm">
              {c.ok ? (
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
              ) : (
                <X aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
              )}
              <span className={c.ok ? "" : "text-danger"}>
                {c.label}
                <span className="sr-only">{c.ok ? " (เรียบร้อย)" : " (ยังไม่ครบ)"}</span>
              </span>
            </li>
          ))}
        </ul>

        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full px-4 py-2.5 text-sm text-muted hover:bg-mist">
            กลับไปแก้ไข
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!ready || busy}
            className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-soft disabled:opacity-50"
          >
            {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
            ยืนยันเผยแพร่
          </button>
        </div>
      </div>
    </dialog>
  );
}
