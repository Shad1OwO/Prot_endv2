"use client";
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BedDouble, Bot, Calculator, LoaderCircle, Save, Sparkles, TriangleAlert } from "lucide-react";
import {
  BUDGET_TIERS,
  BUDGET_TIER_LABELS_TH,
  CATEGORIES,
  PROVINCE_BY_SLUG,
  TIME_SLOT_LABELS_TH,
  type AIPlanResultDTO,
  type BudgetTier,
  type PlaceCategory,
} from "@tourism/shared";
import { ProvinceCombobox } from "@/components/map/ProvinceCombobox";
import { BudgetBar } from "@/components/ui/BudgetBar";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { browserApi, errorMessage } from "@/lib/api.client";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDuration, formatTHB } from "@/lib/format";

const POLL_MS = 1500;
const POLL_TIMEOUT_MS = 90_000;
const DEFAULT_STYLES: PlaceCategory[] = ["nature", "culture", "restaurant"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Phase = { kind: "idle" } | { kind: "waiting"; jobId: string; status: "queued" | "processing" } | { kind: "done"; plan: AIPlanResultDTO } | { kind: "error"; message: string };

export function AiPlanner({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const initialProvince = params.get("province");
  const resumeJob = params.get("job");
  const [province, setProvince] = useState<string | null>(initialProvince && PROVINCE_BY_SLUG.has(initialProvince) ? initialProvince : null);
  const [days, setDays] = useState(3);
  const [nights, setNights] = useState(2);
  const [styles, setStyles] = useState<PlaceCategory[]>(DEFAULT_STYLES);
  const [groupSize, setGroupSize] = useState(2);
  const [tier, setTier] = useState<BudgetTier>("standard");
  const resumable = resumeJob !== null && UUID_RE.test(resumeJob) ? resumeJob : null;
  const [phase, setPhase] = useState<Phase>(() => (resumable ? { kind: "waiting", jobId: resumable, status: "queued" } : { kind: "idle" }));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const pollRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const poll = useCallback(
    async (jobId: string) => {
      pollRef.current?.abort();
      const controller = new AbortController();
      pollRef.current = controller;
      const deadline = Date.now() + POLL_TIMEOUT_MS;
      router.replace(`${pathname}?job=${jobId}`, { scroll: false });
      while (!controller.signal.aborted) {
        const { data, error } = await browserApi.api.v1.ai["plan-trip"]({ jobId }).get({ fetch: { signal: controller.signal } });
        if (controller.signal.aborted) return;
        if (error) {
          setPhase({ kind: "error", message: errorMessage(error, "ไม่พบแผนนี้ หรือหมดอายุแล้ว") });
          return;
        }
        if (data.status === "completed" && data.result) {
          setPhase({ kind: "done", plan: data.result });
          return;
        }
        if (data.status === "failed") {
          setPhase({ kind: "error", message: data.error ?? "ไม่สามารถสร้างแผนได้ กรุณาลองใหม่" });
          return;
        }
        if (data.status === "queued" || data.status === "processing") setPhase({ kind: "waiting", jobId, status: data.status });
        if (Date.now() > deadline) {
          setPhase({ kind: "error", message: "ระบบใช้เวลานานกว่าปกติ กรุณาลองใหม่อีกครั้ง" });
          return;
        }
        await new Promise((r) => window.setTimeout(r, POLL_MS));
      }
    },
    [pathname, router],
  );

  // Resume a plan after login (?job=...). Deferred to a callback so it runs once, after mount.
  useEffect(() => {
    if (!resumable) return;
    const timer = window.setTimeout(() => void poll(resumable), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => pollRef.current?.abort(), []);

  useEffect(() => {
    if (phase.kind === "done") resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase.kind]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!province) return setFormError("กรุณาเลือกจังหวัด");
    if (styles.length === 0) return setFormError("เลือกสไตล์การเที่ยวอย่างน้อย 1 แบบ");
    if (nights > days) return setFormError("จำนวนคืนต้องไม่มากกว่าจำนวนวัน");
    setPhase({ kind: "waiting", jobId: "", status: "queued" });
    const { data, error } = await browserApi.api.v1.ai["plan-trip"].post({
      provinceSlug: province,
      daysCount: days,
      nightsCount: nights,
      styles,
      groupSize,
      budgetTier: tier,
    });
    if (error || !data || !("jobId" in data)) {
      setPhase({ kind: "idle" });
      setFormError(errorMessage(error, "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่"));
      return;
    }
    setPhase({ kind: "waiting", jobId: data.jobId, status: "queued" });
    void poll(data.jobId);
  }

  async function saveToMyTrips(plan: AIPlanResultDTO) {
    setSaving(true);
    setSaveError(null);
    const { data, error } = await browserApi.api.v1.trips["from-ai-plan"].post({ jobId: plan.jobId });
    if (error || !data) {
      setSaving(false);
      setSaveError(errorMessage(error, "บันทึกไม่สำเร็จ"));
      return;
    }
    router.push(`/my-trips/${data.id}/edit`);
  }

  function toggleStyle(code: PlaceCategory) {
    setStyles((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));
  }

  const waiting = phase.kind === "waiting";

  return (
    <div className="grid gap-10 lg:grid-cols-[22rem_1fr]">
      <form onSubmit={submit} className="h-fit space-y-5 rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-24" noValidate>
        <ProvinceCombobox label="อยากไปจังหวัดไหน" value={province} onChange={setProvince} />
        <div className="grid grid-cols-3 gap-3">
          <NumberField label="วัน" value={days} min={1} max={10} onChange={(v) => { setDays(v); if (nights > v) setNights(v); }} />
          <NumberField label="คืน" value={nights} min={0} max={days} onChange={setNights} />
          <NumberField label="คน" value={groupSize} min={1} max={20} onChange={setGroupSize} />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">สไตล์การเที่ยว</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.filter((c) => c.kind !== "stay").map((c) => {
              const on = styles.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleStyle(c.code)}
                  className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm", on ? "border-ink bg-ink text-white" : "border-line hover:border-ink/30")}
                >
                  <CategoryIcon category={c.code} aria-hidden className="size-4" />
                  {c.labelTh}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">ระดับงบ</legend>
          <div className="grid grid-cols-3 rounded-full border border-line p-1">
            {BUDGET_TIERS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tier === t}
                onClick={() => setTier(t)}
                className={cn("rounded-full py-1.5 text-sm", tier === t ? "bg-ink text-white" : "text-ink-soft hover:bg-mist")}
              >
                {BUDGET_TIER_LABELS_TH[t]}
              </button>
            ))}
          </div>
        </fieldset>
        {formError ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {formError}
          </p>
        ) : null}
        <button type="submit" disabled={waiting} className="flex w-full items-center justify-center gap-2 rounded-full bg-ink py-3 font-medium text-white hover:bg-ink-soft disabled:opacity-60">
          {waiting ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Sparkles aria-hidden className="size-4" />}
          {waiting ? "กำลังวางแผน..." : "สร้างแผนการเดินทาง"}
        </button>
        <p className="text-xs text-muted">แผนอ้างอิงเฉพาะสถานที่ที่ผ่านการตรวจสอบในระบบ และงบเฉลี่ยจากทริปจริงของชุมชน</p>
      </form>

      <div ref={resultRef} className="min-w-0 scroll-mt-24" aria-live="polite">
        {phase.kind === "idle" ? (
          <div className="rounded-panel border border-dashed border-line p-8 text-center">
            <Bot aria-hidden className="mx-auto size-10 text-muted" strokeWidth={1.5} />
            <p className="mt-3 font-display text-lg font-semibold">บอกเราว่าอยากเที่ยวแบบไหน</p>
            <p className="mt-1 text-sm text-muted">ผู้ช่วยจะจัดเส้นทางรายวัน เลือกที่พัก และประเมินงบจากราคาจริงของสถานที่</p>
          </div>
        ) : null}
        {waiting ? (
          <div className="rounded-panel border border-line bg-surface p-8 text-center">
            <LoaderCircle aria-hidden className="mx-auto size-8 animate-spin text-muted" />
            <p className="mt-3 font-medium">{phase.status === "processing" ? "กำลังจัดเส้นทางและคำนวณงบ..." : "อยู่ในคิว รอสักครู่..."}</p>
            <p className="mt-1 text-sm text-muted">โดยปกติใช้เวลาไม่เกิน 30 วินาที</p>
          </div>
        ) : null}
        {phase.kind === "error" ? (
          <div role="alert" className="flex items-start gap-3 rounded-panel border border-danger/30 bg-danger-soft p-5 text-danger">
            <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            <p>{phase.message}</p>
          </div>
        ) : null}
        {phase.kind === "done" ? (
          <PlanResult plan={phase.plan} signedIn={signedIn} saving={saving} saveError={saveError} onSave={() => saveToMyTrips(phase.plan)} />
        ) : null}
      </div>
    </div>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        className="tabular h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm"
      />
    </label>
  );
}

function PlanResult({ plan, signedIn, saving, saveError, onSave }: { plan: AIPlanResultDTO; signedIn: boolean; saving: boolean; saveError: string | null; onSave: () => void }) {
  const { budget } = plan;
  const breakdown = { stay: budget.stay, food: budget.food, transport: budget.transport, activities: budget.activities, other: budget.other };
  return (
    <article className="space-y-8">
      <header>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", plan.generatedBy === "llm" ? "bg-ink text-white" : "bg-mist-deep text-ink")}>
            {plan.generatedBy === "llm" ? "สร้างโดย AI" : "จัดด้วยอัลกอริทึมสำรอง"}
          </span>
          <Link href={`/provinces/${plan.province.slug}`} className="hover:underline">
            {plan.province.nameTh}
          </Link>
          <span aria-hidden>/</span>
          {formatDuration(plan.days.length, plan.request.nightsCount)}
        </p>
        <h2 className="mt-2 text-3xl font-bold leading-tight">{plan.titleTh}</h2>
        <p className="mt-2 text-muted">{plan.summaryTh}</p>
      </header>

      {plan.warnings.length > 0 ? (
        <ul className="space-y-1 rounded-xl border border-marigold/40 bg-marigold-soft p-4 text-sm">
          {plan.warnings.map((w) => (
            <li key={w} className="flex items-start gap-2">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-marigold-deep" />
              {w}
            </li>
          ))}
        </ul>
      ) : null}

      <section className="rounded-panel border border-line bg-surface p-5" aria-labelledby="plan-budget">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 id="plan-budget" className="text-sm text-muted">
              งบประมาณโดยประมาณทั้งกลุ่ม
            </h3>
            <p className="tabular font-display text-4xl font-bold text-marigold-deep">{formatTHB(budget.totalEstimatedThb)}</p>
            <p className="tabular text-sm text-muted">ตกคนละ {formatTHB(budget.perPersonThb)}</p>
          </div>
          <p className="flex max-w-xs items-start gap-2 text-xs text-muted">
            <Calculator aria-hidden className="mt-0.5 size-4 shrink-0" />
            {budget.basedOnCommunityTripsCount > 0 && budget.communityAvgDailyBudgetThb !== null
              ? `เทียบกับ ${budget.basedOnCommunityTripsCount} ทริปจริงในจังหวัดนี้ ที่ใช้เฉลี่ย ${formatTHB(budget.communityAvgDailyBudgetThb)} ต่อวัน`
              : "ยังไม่มีทริปจริงในจังหวัดนี้ให้เทียบ ประเมินจากราคาของสถานที่"}
          </p>
        </div>
        <BudgetBar breakdown={breakdown} total={budget.totalEstimatedThb} className="mt-5" />
        {plan.accommodation ? (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-mist p-3 text-sm">
            <BedDouble aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
            <span>
              ที่พักแนะนำ <span className="font-medium">{plan.accommodation.nameTh}</span>
              <span className="tabular text-muted"> ประมาณ {formatTHB(plan.accommodation.nightlyCostThb)} ต่อคืน</span>
            </span>
          </p>
        ) : null}
      </section>

      <ol className="space-y-8">
        {plan.days.map((day) => (
          <li key={day.dayNumber}>
            <h3 className="mb-3 flex items-baseline gap-3 text-lg font-semibold">
              <span className="tabular rounded-md bg-ink px-2 py-0.5 text-sm text-white">วันที่ {day.dayNumber}</span>
              {day.titleTh}
            </h3>
            <ol className="space-y-2">
              {day.stops.map((stop) => (
                <li key={`${stop.placeId}-${stop.sortOrder}`} className="grid grid-cols-[4rem_1fr_auto] items-start gap-3 rounded-2xl border border-line bg-surface p-3">
                  <span className="text-sm font-medium text-muted">{TIME_SLOT_LABELS_TH[stop.timeSlot]}</span>
                  <div className="min-w-0">
                    <p className="font-medium">{stop.placeNameTh}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <CategoryChip category={stop.category} />
                    </div>
                    {stop.noteTh ? <p className="mt-1.5 text-sm text-muted">{stop.noteTh}</p> : null}
                  </div>
                  <span className="tabular text-sm font-semibold text-marigold-deep">{stop.estimatedCostThb > 0 ? formatTHB(stop.estimatedCostThb) : "ฟรี"}</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">บันทึกเป็นฉบับร่างใน &ldquo;ทริปของฉัน&rdquo; เพื่อปรับต่อ (แผนนี้เก็บไว้ 30 นาที)</p>
        {signedIn ? (
          <button type="button" onClick={onSave} disabled={saving} className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft disabled:opacity-60">
            {saving ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Save aria-hidden className="size-4" />}
            บันทึกไปที่ทริปของฉัน
          </button>
        ) : (
          <Link
            href={`/login?returnTo=${encodeURIComponent(`/ai-planner?job=${plan.jobId}`)}`}
            className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft"
          >
            เข้าสู่ระบบเพื่อบันทึกแผนนี้
          </Link>
        )}
      </div>
      {saveError ? (
        <p role="alert" className="text-sm text-danger">
          {saveError}
        </p>
      ) : null}
    </article>
  );
}
