import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { CATEGORY_BY_CODE } from "@tourism/shared";
import { PlaceGrid } from "@/components/places/PlaceCard";
import { TripGrid } from "@/components/trips/TripCard";
import { CardGridSkeleton, EmptyState, ErrorPanel, SectionHeading } from "@/components/ui/Feedback";
import { serverApi } from "@/lib/api.server";

export const metadata: Metadata = { title: "ผลการค้นหา" };

async function SearchResults({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 120) ?? "";
  if (!q) {
    return <EmptyState title="พิมพ์สิ่งที่อยากค้นหา">เช่น &ldquo;คาเฟ่ เชียงใหม่&rdquo;, &ldquo;ทะเล ภูเก็ต&rdquo; หรือ &ldquo;temple ayutthaya&rdquo;</EmptyState>;
  }
  const api = await serverApi();
  const { data, error } = await api.api.v1.search.get({ query: { q, limit: 30 } });
  if (error || !data) return <ErrorPanel message="ค้นหาไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" />;

  const chips = [
    ...data.interpreted.categories.map((c) => ({ key: `c-${c}`, label: CATEGORY_BY_CODE[c].labelTh })),
    ...data.interpreted.provinces.map((p) => ({ key: `p-${p.slug}`, label: p.nameTh })),
  ];

  return (
    <div className="space-y-14">
      <div>
        <h1 className="text-3xl font-bold">
          ผลการค้นหา &ldquo;<span className="text-ink-soft">{data.query}</span>&rdquo;
        </h1>
        {chips.length > 0 ? (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            เข้าใจว่าคุณหมายถึง
            {chips.map((c) => (
              <span key={c.key} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-ink">
                {c.label}
              </span>
            ))}
            {data.interpreted.freeText ? <span>และคำว่า &ldquo;{data.interpreted.freeText}&rdquo;</span> : null}
          </p>
        ) : null}
        {data.interpreted.provinces[0] ? (
          <Link href={`/provinces/${data.interpreted.provinces[0].slug}`} className="mt-3 inline-block text-sm font-medium underline underline-offset-4">
            ไปหน้ารวมของจังหวัด{data.interpreted.provinces[0].nameTh}
          </Link>
        ) : null}
      </div>

      <section aria-labelledby="search-places">
        <SectionHeading id="search-places" title={`สถานที่ (${data.places.length})`} />
        {data.places.length > 0 ? (
          <PlaceGrid places={data.places} priorityCount={3} />
        ) : (
          <EmptyState title="ไม่พบสถานที่ที่ตรงกัน">ลองใช้คำที่สั้นลง หรือค้นหาด้วยชื่อจังหวัดหรือหมวดหมู่</EmptyState>
        )}
      </section>

      {data.trips.length > 0 ? (
        <section aria-labelledby="search-trips">
          <SectionHeading id="search-trips" title={`ทริป (${data.trips.length})`} />
          <TripGrid trips={data.trips} />
        </section>
      ) : null}
    </div>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8">
      <Suspense fallback={<CardGridSkeleton />}>
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
