"use client";
import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { CATEGORIES, PLACE_STATUSES, type AdminPlaceRowDTO, type PlaceCategory, type PlaceStatus } from "@tourism/shared";
import { ProvinceCombobox } from "@/components/map/ProvinceCombobox";
import { R2ImageUploader, type UploadedMedia } from "@/components/upload/R2ImageUploader";
import { browserApi, errorMessage } from "@/lib/api.client";

const STATUS_TH: Record<PlaceStatus, string> = { approved: "อนุมัติ (แสดงสาธารณะ)", pending: "รอตรวจ", rejected: "ไม่อนุมัติ" };
const field = "h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-sm focus:border-ink focus:outline-none";

/** Admin create/edit for places. Admin-created places are approved immediately unless a status is chosen. */
export function AdminPlaceForm({ place, provinceIds, closeHref }: { place: AdminPlaceRowDTO | null; provinceIds: Record<string, number>; closeHref: string }) {
  const router = useRouter();
  const [province, setProvince] = useState<string | null>(place?.provinceSlug ?? null);
  const [category, setCategory] = useState<PlaceCategory>(place?.category ?? "nature");
  const [status, setStatus] = useState<PlaceStatus>(place?.status ?? "approved");
  const [media, setMedia] = useState<UploadedMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const num = (k: string) => Number(text(k) || 0);
    const provinceId = province ? provinceIds[province] : undefined;
    if (provinceId === undefined) return setError("กรุณาเลือกจังหวัด");
    if (media.some((m) => m.phase === "scanning")) return setError("รอให้การสแกนรูปเสร็จก่อน");
    const fields = {
      provinceId,
      districtName: text("districtName"),
      nameTh: text("nameTh"),
      nameEn: text("nameEn") || null,
      category,
      descriptionTh: text("descriptionTh"),
      tags: text("tags").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 12),
      latitude: num("latitude"),
      longitude: num("longitude"),
      estimatedCostMin: num("estimatedCostMin"),
      estimatedCostMax: Math.max(num("estimatedCostMin"), num("estimatedCostMax")),
      openingHours: text("openingHours") || null,
      coverImageUrl: text("coverImageUrl") || null,
      slug: text("slug") || undefined,
      mediaId: media[0]?.mediaId,
    };
    setBusy(true);
    const result = place
      ? await browserApi.api.v1.admin.places({ id: place.id }).patch({ ...fields, status, moderationNote: text("moderationNote") || undefined })
      : await browserApi.api.v1.admin.places.post(fields);
    setBusy(false);
    if (result.error) return setError(errorMessage(result.error, "บันทึกไม่สำเร็จ"));
    router.replace(closeHref, { scroll: false });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mb-8 space-y-4 rounded-panel border border-ink/20 bg-surface p-5" noValidate>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{place ? `แก้ไข: ${place.nameTh}` : "เพิ่มสถานที่ใหม่"}</h2>
        <Link href={closeHref} scroll={false} className="text-sm text-muted hover:underline">
          ปิด
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ชื่อภาษาไทย</span>
          <input name="nameTh" required defaultValue={place?.nameTh} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ชื่อภาษาอังกฤษ</span>
          <input name="nameEn" defaultValue={place?.nameEn ?? ""} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">หมวดหมู่</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as PlaceCategory)} className={field}>
            {CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.labelTh}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Slug (เว้นว่างเพื่อสร้างอัตโนมัติ)</span>
          <input name="slug" defaultValue={place?.slug ?? ""} pattern="[a-z0-9]+(-[a-z0-9]+)*" className={field} />
        </label>
        <ProvinceCombobox label="จังหวัด" value={province} onChange={setProvince} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">อำเภอ / เขต</span>
          <input name="districtName" required defaultValue={place?.districtName} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ละติจูด</span>
          <input name="latitude" type="number" step="0.000001" required defaultValue={place?.latitude} className={`${field} tabular`} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ลองจิจูด</span>
          <input name="longitude" type="number" step="0.000001" required defaultValue={place?.longitude} className={`${field} tabular`} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ค่าใช้จ่ายต่ำสุด</span>
          <input name="estimatedCostMin" type="number" min={0} defaultValue={place?.estimatedCostMin ?? 0} className={`${field} tabular`} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">ค่าใช้จ่ายสูงสุด</span>
          <input name="estimatedCostMax" type="number" min={0} defaultValue={place?.estimatedCostMax ?? 0} className={`${field} tabular`} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">เวลาเปิด-ปิด</span>
          <input name="openingHours" defaultValue={place?.openingHours ?? ""} className={field} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">แท็ก (คั่นด้วยจุลภาค)</span>
          <input name="tags" defaultValue={place?.tags.join(", ") ?? ""} className={field} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">รายละเอียด</span>
        <textarea name="descriptionTh" required rows={4} defaultValue={place?.descriptionTh} className="w-full rounded-lg border border-line bg-surface p-2.5 text-sm" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">URL รูปปก (Wikimedia หรือ R2 เท่านั้น)</span>
        <input name="coverImageUrl" type="url" defaultValue={place?.coverImageUrl ?? ""} className={field} />
      </label>
      <R2ImageUploader entityType="place" entityId={place?.id} label="หรืออัปโหลดรูปปกใหม่" onChange={setMedia} />
      {place ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">สถานะ</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as PlaceStatus)} className={field}>
              {PLACE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_TH[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">บันทึกผู้ดูแล (เก็บใน audit log)</span>
            <input name="moderationNote" maxLength={500} className={field} />
          </label>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60">
        {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
        {place ? "บันทึกการแก้ไข" : "เพิ่มสถานที่"}
      </button>
    </form>
  );
}
