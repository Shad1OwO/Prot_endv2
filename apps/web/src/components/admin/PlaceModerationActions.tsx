"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Trash2, X } from "lucide-react";
import type { PlaceStatus } from "@tourism/shared";
import { browserApi, errorMessage } from "@/lib/api.client";

/** Approve / reject (with an optional note kept in the audit log) / delete a place. */
export function PlaceModerationActions({ placeId, status, allowDelete = false }: { placeId: string; status: PlaceStatus; allowDelete?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(next: PlaceStatus) {
    setBusy(next);
    setError(null);
    const { error: apiError } = await browserApi.api.v1.admin.places({ id: placeId }).patch({ status: next, moderationNote: note.trim() || undefined });
    setBusy(null);
    if (apiError) return setError(errorMessage(apiError, "อัปเดตสถานะไม่สำเร็จ"));
    setRejecting(false);
    setNote("");
    router.refresh();
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    const { error: apiError } = await browserApi.api.v1.admin.places({ id: placeId }).delete();
    setBusy(null);
    if (apiError) return setError(errorMessage(apiError, "ลบไม่สำเร็จ"));
    router.refresh();
  }

  const spin = (key: string) => (busy === key ? <LoaderCircle aria-hidden className="size-3.5 animate-spin" /> : null);
  const btn = "flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-50";

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "approved" ? (
          <button type="button" disabled={busy !== null} onClick={() => setStatus("approved")} className={`${btn} border-ok/40 bg-ok-soft text-ok`}>
            {spin("approved") ?? <Check aria-hidden className="size-3.5" />}
            อนุมัติ
          </button>
        ) : null}
        {status !== "rejected" ? (
          <button type="button" disabled={busy !== null} onClick={() => setRejecting((v) => !v)} aria-expanded={rejecting} className={`${btn} border-line hover:bg-mist`}>
            <X aria-hidden className="size-3.5" />
            {status === "approved" ? "ถอนการอนุมัติ" : "ไม่อนุมัติ"}
          </button>
        ) : null}
        {allowDelete ? (
          confirmDelete ? (
            <button type="button" disabled={busy !== null} onClick={remove} className={`${btn} border-danger bg-danger text-white`}>
              {spin("delete")}
              ยืนยันลบถาวร
            </button>
          ) : (
            <button type="button" disabled={busy !== null} onClick={() => setConfirmDelete(true)} className={`${btn} border-danger/40 text-danger hover:bg-danger-soft`}>
              <Trash2 aria-hidden className="size-3.5" />
              ลบ
            </button>
          )
        ) : null}
      </div>
      {rejecting ? (
        <div className="flex w-full max-w-sm gap-2">
          <label className="sr-only" htmlFor={`note-${placeId}`}>
            เหตุผล (บันทึกในประวัติผู้ดูแล)
          </label>
          <input
            id={`note-${placeId}`}
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เหตุผล เช่น ข้อมูลซ้ำ พิกัดไม่ถูกต้อง"
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs"
          />
          <button type="button" disabled={busy !== null} onClick={() => setStatus("rejected")} className={`${btn} border-danger/40 text-danger`}>
            {spin("rejected")}
            ยืนยัน
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
