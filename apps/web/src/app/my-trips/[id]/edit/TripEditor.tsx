"use client";
import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, LoaderCircle, Save, Send, Trash2, Wand2 } from "lucide-react";
import {
  BUDGET_KEYS,
  BUDGET_LABELS_TH,
  CATEGORY_BY_CODE,
  MIN_REVIEW_LENGTH,
  type BudgetBreakdown,
  type TripDetailDTO,
  type TripItemInput,
} from "@tourism/shared";
import { TripDayOrganizer, type EditorDays } from "@/components/trips/TripDayOrganizer";
import { BudgetBar } from "@/components/ui/BudgetBar";
import { R2ImageUploader, type UploadedMedia } from "@/components/upload/R2ImageUploader";
import { browserApi, errorMessage } from "@/lib/api.client";
import { isDisplayableImage } from "@/lib/images";
import { cn } from "@/lib/cn";
import { formatTHB } from "@/lib/format";
import { PublishReviewModal, type PublishCheck } from "./PublishReviewModal";

const MAX_GALLERY = 10;
const EMPTY_BREAKDOWN: BudgetBreakdown = { stay: 0, food: 0, transport: 0, activities: 0, other: 0 };

function toDays(trip: TripDetailDTO): EditorDays {
  const days: EditorDays = Array.from({ length: trip.daysCount }, () => []);
  const sorted = [...trip.items].sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
  for (const item of sorted) {
    days[item.dayNumber - 1]?.push({ key: item.id, place: item.place, visitNote: item.visitNote ?? "", spentAmount: item.spentAmount });
  }
  return days;
}

function resizeDays(days: EditorDays, count: number): EditorDays {
  if (count >= days.length) return [...days, ...Array.from({ length: count - days.length }, () => [])];
  // Shrinking: stops on removed days move to the new last day instead of vanishing.
  const kept = days.slice(0, count).map((d) => [...d]);
  const overflow = days.slice(count).flat();
  const last = kept[count - 1];
  if (last) last.push(...overflow);
  return kept;
}

function toItems(days: EditorDays): TripItemInput[] {
  return days.flatMap((stops, d) =>
    stops.map((s, i) => ({
      placeId: s.place.id,
      dayNumber: d + 1,
      sortOrder: i,
      visitNote: s.visitNote.trim() || null,
      spentAmount: s.spentAmount,
    })),
  );
}

type Notice = { kind: "ok" | "error"; text: string } | null;

export function TripEditor({ trip, cloned }: { trip: TripDetailDTO; cloned: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(trip.title);
  const [daysCount, setDaysCount] = useState(trip.daysCount);
  const [nightsCount, setNightsCount] = useState(trip.nightsCount);
  const [savedDays, setSavedDays] = useState(trip.daysCount);
  const [days, setDays] = useState<EditorDays>(() => toDays(trip));
  const [accommodationName, setAccommodationName] = useState(trip.accommodationName ?? "");
  const [accommodationCost, setAccommodationCost] = useState<number | null>(trip.accommodationCost);
  const [breakdown, setBreakdown] = useState<BudgetBreakdown>(trip.budgetBreakdown ?? EMPTY_BREAKDOWN);
  const [review, setReview] = useState(trip.summaryReview ?? "");
  const [uploads, setUploads] = useState<UploadedMedia[]>([]);
  const [cover, setCover] = useState(trip.coverImageUrl);
  const [visibility, setVisibility] = useState(trip.visibility);
  const [busy, setBusy] = useState<"save" | "publish" | "unpublish" | "delete" | "cover" | null>(null);
  const [notice, setNotice] = useState<Notice>(cloned ? { kind: "ok", text: "คัดลอกทริปมาเป็นฉบับร่างของคุณแล้ว ปรับวัน จุดแวะ และงบให้ตรงกับการเดินทางของคุณ" } : null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const total = BUDGET_KEYS.reduce((sum, k) => sum + breakdown[k], 0);
  const stopsCount = days.reduce((n, d) => n + d.length, 0);
  const existingGallery = trip.gallery.filter((m) => isDisplayableImage(m.publicUrl));
  const cleanUploads = uploads.filter((u) => u.phase === "clean" && u.publicUrl);

  const checks: PublishCheck[] = useMemo(
    () => [
      { label: "ชื่อทริปอย่างน้อย 3 ตัวอักษร", ok: title.trim().length >= 3 },
      { label: "มีจุดแวะอย่างน้อย 1 แห่ง", ok: stopsCount > 0 },
      { label: "จำนวนคืนไม่มากกว่าจำนวนวัน", ok: nightsCount <= daysCount },
      { label: "ทริปค้างคืนต้องระบุชื่อที่พัก", ok: nightsCount === 0 || accommodationName.trim().length >= 2 },
      { label: "กรอกงบที่ใช้จริงแยกตามหมวด (รวมมากกว่า 0 บาท)", ok: total > 0 },
      { label: `รีวิวสรุปทริปอย่างน้อย ${MIN_REVIEW_LENGTH} ตัวอักษร (ตอนนี้ ${review.trim().length})`, ok: review.trim().length >= MIN_REVIEW_LENGTH },
      { label: "รูปที่อัปโหลดผ่านการสแกนครบแล้ว", ok: !uploads.some((u) => u.phase === "scanning") },
    ],
    [title, stopsCount, nightsCount, daysCount, accommodationName, total, review, uploads],
  );

  function changeDays(next: number) {
    const value = Math.min(30, Math.max(1, next));
    setDaysCount(value);
    setDays((d) => resizeDays(d, value));
    if (nightsCount > value) setNightsCount(value);
  }

  function fillFromStops() {
    const sums: BudgetBreakdown = { ...EMPTY_BREAKDOWN };
    for (const stop of days.flat()) {
      if (stop.spentAmount === null) continue;
      const kind = CATEGORY_BY_CODE[stop.place.category].kind;
      const key: keyof BudgetBreakdown = kind === "food" ? "food" : kind === "stay" ? "stay" : "activities";
      sums[key] += stop.spentAmount;
    }
    if (accommodationCost !== null && sums.stay === 0) sums.stay = accommodationCost;
    setBreakdown((b) => ({ ...b, stay: sums.stay || b.stay, food: sums.food || b.food, activities: sums.activities || b.activities }));
  }

  /** Saves details and itinerary. Order matters when the day count changes (see API rules). */
  async function save(): Promise<boolean> {
    setNotice(null);
    if (title.trim().length < 3) {
      setNotice({ kind: "error", text: "ชื่อทริปควรมีอย่างน้อย 3 ตัวอักษร" });
      return false;
    }
    const patchBody = {
      title: title.trim(),
      daysCount,
      nightsCount,
      accommodationName: accommodationName.trim() || null,
      accommodationCost,
      totalBudget: total > 0 ? total : null,
      budgetBreakdown: total > 0 ? breakdown : null,
      summaryReview: review.trim() || null,
    };
    const ref = { ref: trip.id };
    const patch = () => browserApi.api.v1.trips(ref).patch(patchBody);
    const put = () => browserApi.api.v1.trips(ref).items.put({ items: toItems(days) });
    const steps = daysCount >= savedDays ? [patch, put] : [put, patch];
    for (const step of steps) {
      const { error } = await step();
      if (error) {
        setNotice({ kind: "error", text: errorMessage(error, "บันทึกไม่สำเร็จ") });
        return false;
      }
    }
    setSavedDays(daysCount);
    return true;
  }

  async function onSave() {
    setBusy("save");
    const ok = await save();
    setBusy(null);
    if (ok) {
      setNotice({ kind: "ok", text: "บันทึกแล้ว" });
      router.refresh();
    }
  }

  async function onPublish() {
    setBusy("publish");
    setPublishError(null);
    const saved = await save();
    if (!saved) {
      setBusy(null);
      setPublishError("บันทึกฉบับร่างไม่สำเร็จ ตรวจสอบข้อความแจ้งเตือนด้านบน");
      return;
    }
    const { data, error } = await browserApi.api.v1.trips({ ref: trip.id }).publish.post({
      title: title.trim(),
      daysCount,
      nightsCount,
      accommodationName: accommodationName.trim() || null,
      accommodationCost,
      totalBudget: total,
      budgetBreakdown: breakdown,
      summaryReview: review.trim(),
      mediaIds: uploads.map((u) => u.mediaId),
    });
    setBusy(null);
    if (error || !data) {
      setPublishError(errorMessage(error, "เผยแพร่ไม่สำเร็จ"));
      return;
    }
    setVisibility("public");
    setReviewOpen(false);
    router.push(`/trips/${data.slug}`);
  }

  async function onUnpublish() {
    setBusy("unpublish");
    const { error } = await browserApi.api.v1.trips({ ref: trip.id }).unpublish.post();
    setBusy(null);
    if (error) return setNotice({ kind: "error", text: errorMessage(error, "ยกเลิกการเผยแพร่ไม่สำเร็จ") });
    setVisibility("private");
    setNotice({ kind: "ok", text: "ทริปกลับเป็นแบบส่วนตัวแล้ว" });
    router.refresh();
  }

  async function onDelete() {
    setBusy("delete");
    const { error } = await browserApi.api.v1.trips({ ref: trip.id }).delete();
    if (error) {
      setBusy(null);
      setNotice({ kind: "error", text: errorMessage(error, "ลบทริปไม่สำเร็จ") });
      return;
    }
    router.push("/my-trips");
    router.refresh();
  }

  async function makeCover(mediaId: string, url: string | null) {
    setBusy("cover");
    const { error } = await browserApi.api.v1.trips({ ref: trip.id }).patch({ coverMediaId: mediaId });
    setBusy(null);
    if (error) return setNotice({ kind: "error", text: errorMessage(error, "ตั้งรูปปกไม่สำเร็จ") });
    setCover(url);
  }

  const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm focus:border-ink focus:outline-none";
  const disabled = busy !== null;

  return (
    <div className="pb-28">
      {notice ? (
        <p role={notice.kind === "error" ? "alert" : "status"} className={cn("mb-6 rounded-xl px-4 py-3 text-sm", notice.kind === "ok" ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger")}>
          {notice.text}
        </p>
      ) : null}

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="details" className="space-y-4">
            <h2 id="details" className="text-xl font-semibold">
              ข้อมูลทริป
            </h2>
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium">ชื่อทริป</span>
              <input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} className={input} />
            </label>
            <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <label className="block text-sm">
                <span className="mb-1.5 block font-medium">จำนวนวัน</span>
                <input type="number" min={1} max={30} value={daysCount} onChange={(e) => changeDays(Number(e.target.value) || 1)} className={cn(input, "tabular")} />
              </label>
              <label className="block text-sm">
                <span className="mb-1.5 block font-medium">จำนวนคืน</span>
                <input
                  type="number"
                  min={0}
                  max={daysCount}
                  value={nightsCount}
                  onChange={(e) => setNightsCount(Math.min(daysCount, Math.max(0, Number(e.target.value) || 0)))}
                  className={cn(input, "tabular")}
                />
              </label>
            </div>
          </section>

          <section aria-labelledby="itinerary-editor">
            <h2 id="itinerary-editor" className="mb-1 text-xl font-semibold">
              จัดวันและจุดแวะ
            </h2>
            <p className="mb-4 text-sm text-muted">ลากเพื่อสลับลำดับหรือย้ายข้ามวัน บนมือถือใช้ปุ่มลูกศรหรือเมนู “ย้ายไปวัน”</p>
            <TripDayOrganizer days={days} onChange={setDays} provinceSlug={trip.primaryProvince.slug} disabled={disabled} />
          </section>

          <section aria-labelledby="review-editor">
            <h2 id="review-editor" className="mb-3 text-xl font-semibold">
              รีวิวสรุปทริป
            </h2>
            <textarea
              value={review}
              maxLength={8000}
              rows={7}
              onChange={(e) => setReview(e.target.value)}
              placeholder="เล่าภาพรวม สิ่งที่ประทับใจ สิ่งที่ควรเตรียม และเคล็ดลับประหยัดงบ"
              className="w-full rounded-xl border border-line bg-surface p-3 text-sm leading-7 focus:border-ink focus:outline-none"
            />
            <p className={cn("tabular mt-1 text-xs", review.trim().length >= MIN_REVIEW_LENGTH ? "text-muted" : "text-marigold-deep")}>
              {review.trim().length} / ขั้นต่ำ {MIN_REVIEW_LENGTH} ตัวอักษรสำหรับการเผยแพร่
            </p>
          </section>

          <section aria-labelledby="gallery-editor" className="space-y-4">
            <h2 id="gallery-editor" className="text-xl font-semibold">
              รูปภาพ
            </h2>
            {existingGallery.length > 0 || cleanUploads.length > 0 ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[...existingGallery.map((m) => ({ id: m.id, url: m.publicUrl })), ...cleanUploads.map((u) => ({ id: u.mediaId, url: u.publicUrl }))].map((m) => (
                  <li key={m.id} className="overflow-hidden rounded-xl border border-line bg-surface">
                    <div className="relative aspect-square bg-mist-deep">
                      {m.url ? <Image src={m.url} alt="" fill sizes="25vw" className="object-cover" /> : null}
                    </div>
                    <button
                      type="button"
                      disabled={disabled || cover === m.url}
                      onClick={() => makeCover(m.id, m.url)}
                      className="w-full px-2 py-1.5 text-xs font-medium hover:bg-mist disabled:text-muted"
                    >
                      {cover === m.url ? "รูปปกปัจจุบัน" : "ตั้งเป็นรูปปก"}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <R2ImageUploader entityType="trip" entityId={trip.id} max={Math.max(0, MAX_GALLERY - existingGallery.length)} label="เพิ่มรูปจากทริป" onChange={setUploads} />
          </section>
        </div>

        <aside className="h-fit space-y-5 rounded-panel border border-line bg-surface p-5 lg:sticky lg:top-24" aria-labelledby="budget-editor">
          <div className="flex items-baseline justify-between">
            <h2 id="budget-editor" className="text-lg font-semibold">
              งบที่ใช้จริง
            </h2>
            <button type="button" onClick={fillFromStops} className="flex items-center gap-1 text-xs font-medium underline underline-offset-4" title="รวมยอดจ่ายจริงจากแต่ละจุดแวะตามหมวด">
              <Wand2 aria-hidden className="size-3.5" />
              เติมจากยอดรายจุด
            </button>
          </div>
          <div className="space-y-2.5">
            {BUDGET_KEYS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">{BUDGET_LABELS_TH[k]}</span>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={breakdown[k] || ""}
                  placeholder="0"
                  onChange={(e) => setBreakdown((b) => ({ ...b, [k]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))}
                  className="tabular h-9 w-32 rounded-lg border border-line bg-surface px-2.5 text-right text-sm"
                />
              </label>
            ))}
          </div>
          <div className="border-t border-dashed border-line pt-4">
            <p className="text-xs text-muted">รวมทั้งทริป</p>
            <p className="tabular font-display text-3xl font-bold text-marigold-deep">{formatTHB(total)}</p>
            {total > 0 ? <BudgetBar breakdown={breakdown} total={total} compact className="mt-2" /> : null}
          </div>
          <div className="space-y-2.5 border-t border-line pt-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">ที่พัก {nightsCount > 0 ? <span className="text-danger">*</span> : null}</span>
              <input value={accommodationName} maxLength={200} onChange={(e) => setAccommodationName(e.target.value)} placeholder="ชื่อที่พัก" className="h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-sm" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-muted">ค่าที่พักรวม (บาท)</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={accommodationCost ?? ""}
                onChange={(e) => setAccommodationCost(e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))))}
                className="tabular h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-sm"
              />
            </label>
          </div>
        </aside>
      </div>

      <section aria-labelledby="danger" className="mt-14 rounded-panel border border-danger/25 p-5">
        <h2 id="danger" className="font-semibold">
          จัดการทริป
        </h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {visibility === "public" ? (
            <button type="button" onClick={onUnpublish} disabled={disabled} className="rounded-full border border-line px-4 py-2 text-sm hover:bg-mist disabled:opacity-60">
              {busy === "unpublish" ? "กำลังดำเนินการ..." : "ยกเลิกการเผยแพร่ (กลับเป็นส่วนตัว)"}
            </button>
          ) : null}
          {confirmDelete ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-danger">ลบถาวร กู้คืนไม่ได้ ยืนยัน?</span>
              <button type="button" onClick={onDelete} disabled={disabled} className="rounded-full bg-danger px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
                {busy === "delete" ? "กำลังลบ..." : "ยืนยันลบทริป"}
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-full px-3 py-2 text-sm text-muted hover:bg-mist">
                ยกเลิก
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} disabled={disabled} className="flex items-center gap-1.5 rounded-full border border-danger/40 px-4 py-2 text-sm text-danger hover:bg-danger-soft">
              <Trash2 aria-hidden className="size-4" />
              ลบทริป
            </button>
          )}
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-14 z-30 border-t border-line bg-surface/95 backdrop-blur lg:bottom-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <p className="hidden text-sm text-muted sm:block">
            {visibility === "public" ? "เผยแพร่อยู่ — การบันทึกจะอัปเดตหน้าสาธารณะ" : "ฉบับร่าง — มีเพียงคุณที่เห็น"}
          </p>
          <div className="flex flex-1 justify-end gap-2 sm:flex-none">
            {visibility === "public" ? (
              <Link href={`/trips/${trip.slug}`} className="flex items-center gap-1.5 rounded-full px-3 py-2.5 text-sm hover:bg-mist">
                <Eye aria-hidden className="size-4" />
                ดูหน้าสาธารณะ
              </Link>
            ) : null}
            <button type="button" onClick={onSave} disabled={disabled} className="flex items-center gap-1.5 rounded-full border border-ink px-4 py-2.5 text-sm font-medium disabled:opacity-60">
              {busy === "save" ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Save aria-hidden className="size-4" />}
              บันทึก
            </button>
            <button
              type="button"
              onClick={() => {
                setPublishError(null);
                setReviewOpen(true);
              }}
              disabled={disabled}
              className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-ink-soft disabled:opacity-60"
            >
              <Send aria-hidden className="size-4" />
              {visibility === "public" ? "อัปเดตและเผยแพร่" : "เผยแพร่"}
            </button>
          </div>
        </div>
      </div>

      <PublishReviewModal
        open={reviewOpen}
        title={title}
        daysCount={daysCount}
        nightsCount={nightsCount}
        stopsCount={stopsCount}
        breakdown={breakdown}
        total={total}
        checks={checks}
        busy={busy === "publish"}
        error={publishError}
        onConfirm={onPublish}
        onClose={() => setReviewOpen(false)}
      />
    </div>
  );
}
