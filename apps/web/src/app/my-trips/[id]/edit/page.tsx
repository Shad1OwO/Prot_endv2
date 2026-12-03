import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorPanel, Skeleton } from "@/components/ui/Feedback";
import { getTripDetail, requireMember } from "@/lib/api.server";
import { TripEditor } from "./TripEditor";

export const metadata: Metadata = { title: "แก้ไขทริป", robots: { index: false } };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function EditorGate({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const user = await requireMember(`/my-trips/${id}/edit`);
  if (!UUID_RE.test(id)) notFound();
  const { data: trip, error } = await getTripDetail(id);
  if (error?.status === 404 || (trip && !trip.isOwner)) notFound();
  if (error || !trip) return <ErrorPanel message="โหลดทริปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" />;
  if (user.isBanned) return <ErrorPanel message="บัญชีของคุณถูกระงับ จึงไม่สามารถแก้ไขทริปได้" />;
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold">แก้ไขทริป</h1>
      <p className="mb-8 text-sm text-muted">
        <Link href="/my-trips" className="underline underline-offset-4">
          ทริปของฉัน
        </Link>{" "}
        / {trip.title}
      </p>
      <TripEditor key={trip.id} trip={trip} cloned={sp.cloned === "1"} />
    </>
  );
}

export default function EditTripPage({ params, searchParams }: PageProps<"/my-trips/[id]/edit">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8">
      <Suspense fallback={<Skeleton className="h-[40rem]" />}>
        <EditorGate params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
