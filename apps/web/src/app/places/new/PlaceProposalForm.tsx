"use client";
import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import { LoaderCircle, LocateFixed } from "lucide-react";
import { CATEGORIES, PROVINCE_BY_SLUG, isInsideThailandBounds, type PlaceCategory } from "@tourism/shared";
import { ProvinceCombobox } from "@/components/map/ProvinceCombobox";
import { R2ImageUploader, type UploadedMedia } from "@/components/upload/R2ImageUploader";
import { browserApi, errorMessage } from "@/lib/api.client";
import { CategoryIcon } from "@/lib/categories";
import { cn } from "@/lib/cn";

const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm focus:border-ink focus:outline-none";

function parseCoords(text: string): { lat: number; lng: number } | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m?.[1] || !m[2]) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function PlaceProposalForm({ provinceIds }: { provinceIds: Record<string, number> }) {
  const [province, setProvince] = useState<string | null>(null);
  const [category, setCategory] = useState<PlaceCategory | null>(null);
  const [coords, setCoords] = useState("");
  const [locating, setLocating] = useState(false);
  const [media, setMedia] = useState<UploadedMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ slug: string } | null>(null);

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      setError("เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง กรุณากรอกพิกัดเอง");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setCoords(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
      },
      () => {
        setLocating(false);
        setError("ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ กรุณาวางพิกัดจาก Google Maps แทน");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const provinceId = province ? provinceIds[province] : undefined;
    if (!province || provinceId === undefined) return setError("กรุณาเลือกจังหวัด");
    if (!category) return setError("กรุณาเลือกหมวดหมู่");
    const point = parseCoords(coords);
    if (!point) return setError("รูปแบบพิกัดไม่ถูกต้อง ตัวอย่าง: 18.7883, 98.9853");
    if (!isInsideThailandBounds(point.lat, point.lng)) return setError("พิกัดต้องอยู่ในประเทศไทย");
    if (media.some((m) => m.phase === "scanning")) return setError("กรุณารอให้การสแกนรูปภาพเสร็จก่อน");

    const costMin = Number(text("estimatedCostMin") || 0);
    const costMax = Number(text("estimatedCostMax") || 0);
    setBusy(true);
    const { data, error: apiError } = await browserApi.api.v1.places.propose.post({
      provinceId,
      districtName: text("districtName"),
      nameTh: text("nameTh"),
      nameEn: text("nameEn") || null,
      category,
      descriptionTh: text("descriptionTh"),
      tags: text("tags")
        .split(/[,\n]/)
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean)
        .slice(0, 12),
      latitude: point.lat,
      longitude: point.lng,
      estimatedCostMin: costMin,
      estimatedCostMax: Math.max(costMin, costMax),
      openingHours: text("openingHours") || null,
      mediaId: media[0]?.mediaId,
    });
    setBusy(false);
    if (apiError || !data) {
      setError(errorMessage(apiError, "ส่งข้อเสนอไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่"));
      return;
    }
    setCreated({ slug: data.slug });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (created) {
    return (
      <div role="status" className="rounded-panel border border-ok/30 bg-ok-soft p-6">
        <h2 className="text-xl font-semibold text-ok">ส่งข้อเสนอเรียบร้อย ขอบคุณที่ช่วยเติมแผนที่ให้ชุมชน</h2>
        <p className="mt-2 text-sm">ผู้ดูแลจะตรวจสอบข้อมูลก่อนเผยแพร่ ระหว่างนี้คุณดูหน้าสถานที่ได้คนเดียว</p>
        <div className="mt-4 flex gap-3">
          <Link href={`/places/${created.slug}`} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white">
            ดูหน้าสถานที่
          </Link>
          <button type="button" onClick={() => window.location.reload()} className="rounded-full border border-ink px-4 py-2 text-sm font-medium">
            เสนอสถานที่อื่น
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      <fieldset className="space-y-4">
        <legend className="mb-2 font-display text-lg font-semibold">ข้อมูลหลัก</legend>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">ชื่อสถานที่ (ภาษาไทย)</span>
          <input name="nameTh" required minLength={2} maxLength={200} className={field} placeholder="เช่น ดอยอินทนนท์" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">
            ชื่อภาษาอังกฤษ <span className="font-normal text-muted">(ไม่บังคับ ใช้สร้างลิงก์)</span>
          </span>
          <input name="nameEn" maxLength={200} className={field} placeholder="Doi Inthanon" />
        </label>
        <div>
          <p className="mb-1.5 text-sm font-medium">หมวดหมู่</p>
          <div role="radiogroup" aria-label="หมวดหมู่" className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const active = category === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCategory(c.code)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm",
                    active ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/30",
                  )}
                >
                  <CategoryIcon category={c.code} aria-hidden className="size-4" />
                  {c.labelTh}
                </button>
              );
            })}
          </div>
        </div>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">รายละเอียด</span>
          <textarea
            name="descriptionTh"
            required
            minLength={20}
            maxLength={4000}
            rows={5}
            className="w-full rounded-xl border border-line bg-surface p-3 text-sm focus:border-ink focus:outline-none"
            placeholder="เล่าว่าที่นี่มีอะไรน่าสนใจ ควรมาช่วงไหน การเดินทาง และเคล็ดลับ (อย่างน้อย 20 ตัวอักษร)"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">
            แท็ก <span className="font-normal text-muted">(คั่นด้วยจุลภาค)</span>
          </span>
          <input name="tags" className={field} placeholder="ทะเลหมอก, ถ่ายรูป, ครอบครัว" />
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-display text-lg font-semibold">ที่ตั้ง</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <ProvinceCombobox label="จังหวัด" value={province} onChange={setProvince} />
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">อำเภอ / เขต</span>
            <input name="districtName" required minLength={2} maxLength={120} className={field} placeholder="เช่น จอมทอง" />
          </label>
        </div>
        <div>
          <label htmlFor="coords" className="mb-1.5 block text-sm font-medium">
            พิกัด (ละติจูด, ลองจิจูด)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="coords"
              value={coords}
              onChange={(e) => setCoords(e.target.value)}
              inputMode="decimal"
              className={cn(field, "min-w-0 flex-1")}
              placeholder="18.5883, 98.4867"
              aria-describedby="coords-help"
            />
            <button type="button" onClick={useMyLocation} className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm hover:border-ink/30">
              {locating ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <LocateFixed aria-hidden className="size-4" />}
              ตำแหน่งของฉัน
            </button>
            {province ? (
              <button
                type="button"
                onClick={() => {
                  const p = PROVINCE_BY_SLUG.get(province);
                  if (p) setCoords(`${p.centerLat}, ${p.centerLng}`);
                }}
                className="rounded-xl border border-line bg-surface px-3 text-sm hover:border-ink/30"
              >
                จุดศูนย์กลางจังหวัด
              </button>
            ) : null}
          </div>
          <p id="coords-help" className="mt-1 text-xs text-muted">
            คัดลอกจาก Google Maps ได้โดยคลิกขวาที่จุดบนแผนที่ ระบบจะตรวจว่าพิกัดอยู่ในจังหวัดที่เลือก
          </p>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-2 font-display text-lg font-semibold">ค่าใช้จ่ายและเวลาเปิด</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">ค่าใช้จ่ายต่ำสุด (บาท)</span>
            <input name="estimatedCostMin" type="number" min={0} max={10000000} defaultValue={0} inputMode="numeric" className={cn(field, "tabular")} />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">ค่าใช้จ่ายสูงสุด (บาท)</span>
            <input name="estimatedCostMax" type="number" min={0} max={10000000} defaultValue={0} inputMode="numeric" className={cn(field, "tabular")} />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">เวลาเปิด-ปิด</span>
            <input name="openingHours" maxLength={200} className={field} placeholder="ทุกวัน 08:00–17:00" />
          </label>
        </div>
      </fieldset>

      <R2ImageUploader entityType="place" label="รูปปก (ไม่บังคับ)" onChange={setMedia} />

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-full bg-ink px-6 py-3 font-medium text-white hover:bg-ink-soft disabled:opacity-60">
          {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
          ส่งให้ผู้ดูแลตรวจสอบ
        </button>
        <p className="text-xs text-muted">สถานที่ใหม่จะแสดงต่อสาธารณะหลังได้รับอนุมัติ</p>
      </div>
    </form>
  );
}
