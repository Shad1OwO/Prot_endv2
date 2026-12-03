"use client";
import { useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus } from "lucide-react";
import { ProvinceCombobox } from "@/components/map/ProvinceCombobox";
import { browserApi, errorMessage } from "@/lib/api.client";

export function NewTripForm({ provinceIds }: { provinceIds: Record<string, number> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [province, setProvince] = useState<string | null>(null);
  const [days, setDays] = useState(2);
  const [nights, setNights] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    const primaryProvinceId = province ? provinceIds[province] : undefined;
    if (title.length < 3) return setError("ชื่อทริปควรมีอย่างน้อย 3 ตัวอักษร");
    if (primaryProvinceId === undefined) return setError("กรุณาเลือกจังหวัดหลักของทริป");
    if (nights > days) return setError("จำนวนคืนต้องไม่มากกว่าจำนวนวัน");
    setBusy(true);
    setError(null);
    const { data, error: apiError } = await browserApi.api.v1.trips.post({ title, primaryProvinceId, daysCount: days, nightsCount: nights });
    if (apiError || !data) {
      setBusy(false);
      setError(errorMessage(apiError, "สร้างทริปไม่สำเร็จ"));
      return;
    }
    router.push(`/my-trips/${data.id}/edit`);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft"
      >
        <Plus aria-hidden className="size-4" />
        สร้างทริปใหม่
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-panel border border-line bg-surface p-5 sm:grid-cols-2" noValidate>
      <label className="block text-sm sm:col-span-2">
        <span className="mb-1.5 block font-medium">ชื่อทริป</span>
        <input
          name="title"
          required
          minLength={3}
          maxLength={160}
          autoFocus
          placeholder="เช่น เชียงใหม่ 3 วัน 2 คืน สายคาเฟ่"
          className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm focus:border-ink focus:outline-none"
        />
      </label>
      <ProvinceCombobox label="จังหวัดหลัก" value={province} onChange={setProvince} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">จำนวนวัน</span>
          <input
            type="number"
            min={1}
            max={30}
            value={days}
            onChange={(e) => setDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
            className="tabular h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">จำนวนคืน</span>
          <input
            type="number"
            min={0}
            max={30}
            value={nights}
            onChange={(e) => setNights(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
            className="tabular h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm"
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {error}
        </p>
      ) : null}
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white disabled:opacity-60">
          {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
          สร้างและเริ่มจัดทริป
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2.5 text-sm text-muted hover:bg-mist">
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
