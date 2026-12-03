"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, LoaderCircle } from "lucide-react";
import { browserApi, errorMessage } from "@/lib/api.client";

/** One-click clone: copies the public trip into a private draft and opens the editor. */
export function CloneTripButton({ tripId, signedIn, returnTo }: { tripId: string; signedIn: boolean; returnTo: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!signedIn) {
    return (
      <Link
        href={`/login?returnTo=${encodeURIComponent(returnTo)}`}
        className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft"
      >
        <Copy aria-hidden className="size-4" />
        เข้าสู่ระบบเพื่อคัดลอกทริปนี้
      </Link>
    );
  }

  async function clone() {
    setBusy(true);
    setError(null);
    const { data, error: apiError } = await browserApi.api.v1.trips({ ref: tripId }).clone.post();
    if (apiError || !data) {
      setBusy(false);
      setError(errorMessage(apiError, "คัดลอกทริปไม่สำเร็จ"));
      return;
    }
    router.push(`/my-trips/${data.id}/edit?cloned=1`);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={clone}
        disabled={busy}
        className="flex items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white hover:bg-ink-soft disabled:opacity-60"
      >
        {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Copy aria-hidden className="size-4" />}
        คัดลอกไปเป็นทริปของฉัน
      </button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
