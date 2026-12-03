import { BUDGET_KEYS, BUDGET_LABELS_TH, type BudgetBreakdown } from "@tourism/shared";
import { formatTHB } from "@/lib/format";
import { cn } from "@/lib/cn";

const SWATCH: Record<keyof BudgetBreakdown, string> = {
  stay: "bg-budget-stay",
  food: "bg-budget-food",
  transport: "bg-budget-transport",
  activities: "bg-budget-activities",
  other: "bg-budget-other",
};

/**
 * The "receipt" strip: one stacked bar per trip showing where the money went.
 * `compact` renders only the strip (trip cards); otherwise a legend with amounts follows.
 */
export function BudgetBar({
  breakdown,
  total,
  compact = false,
  className,
}: {
  breakdown: BudgetBreakdown;
  total: number;
  compact?: boolean;
  className?: string;
}) {
  const sum = BUDGET_KEYS.reduce((acc, k) => acc + breakdown[k], 0);
  const denominator = sum > 0 ? sum : 1;
  const label = BUDGET_KEYS.filter((k) => breakdown[k] > 0)
    .map((k) => `${BUDGET_LABELS_TH[k]} ${formatTHB(breakdown[k])}`)
    .join(", ");
  return (
    <div className={className}>
      <div
        role="img"
        aria-label={`สัดส่วนค่าใช้จ่ายทั้งหมด ${formatTHB(total)}: ${label}`}
        className={cn("flex w-full overflow-hidden rounded-full bg-mist-deep", compact ? "h-1.5" : "h-3")}
      >
        {BUDGET_KEYS.map((k) =>
          breakdown[k] > 0 ? (
            <span key={k} className={SWATCH[k]} style={{ width: `${(breakdown[k] / denominator) * 100}%` }} />
          ) : null,
        )}
      </div>
      {compact ? null : (
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {BUDGET_KEYS.map((k) => (
            <div key={k} className="flex items-center justify-between gap-3 border-b border-dashed border-line pb-2">
              <dt className="flex items-center gap-2 text-muted">
                <span aria-hidden className={cn("size-2.5 rounded-sm", SWATCH[k])} />
                {BUDGET_LABELS_TH[k]}
              </dt>
              <dd className="tabular font-medium">
                {formatTHB(breakdown[k])}
                <span className="ml-1.5 text-xs text-muted">{Math.round((breakdown[k] / denominator) * 100)}%</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
