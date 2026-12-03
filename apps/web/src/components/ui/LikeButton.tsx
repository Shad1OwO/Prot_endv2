"use client";
import { useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { browserApi, errorMessage } from "@/lib/api.client";
import { cn } from "@/lib/cn";
import { formatCount } from "@/lib/format";

export function LikeButton({
  kind,
  id,
  initialLiked,
  initialCount,
  signedIn,
  returnTo,
}: {
  kind: "place" | "trip";
  id: string;
  initialLiked: boolean;
  initialCount: number;
  signedIn: boolean;
  returnTo: string;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const base = "flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors";

  if (!signedIn) {
    return (
      <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className={cn(base, "border-line bg-surface hover:border-ink/30")}>
        <Heart aria-hidden className="size-4" />
        <span className="tabular">{formatCount(count)}</span>
        <span>เข้าสู่ระบบเพื่อกดถูกใจ</span>
      </Link>
    );
  }

  async function toggle() {
    setBusy(true);
    setError(null);
    const { data, error: apiError } =
      kind === "place" ? await browserApi.api.v1.places({ ref: id }).like.post() : await browserApi.api.v1.trips({ ref: id }).like.post();
    setBusy(false);
    if (apiError || !data) {
      setError(errorMessage(apiError, "กดถูกใจไม่สำเร็จ"));
      return;
    }
    setLiked(data.liked);
    setCount(data.likesCount);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        aria-pressed={liked}
        disabled={busy}
        onClick={toggle}
        className={cn(base, liked ? "border-danger/30 bg-danger-soft text-danger" : "border-line bg-surface hover:border-ink/30", busy && "opacity-60")}
      >
        <Heart aria-hidden className={cn("size-4", liked && "fill-current")} />
        <span className="tabular">{formatCount(count)}</span>
        <span>{liked ? "ถูกใจแล้ว" : "ถูกใจ"}</span>
      </button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
