import Link from "next/link";

export function AdminPager({
  basePath,
  params,
  page,
  hasMore,
  total,
  pageSize,
}: {
  basePath: string;
  params: URLSearchParams;
  page: number;
  hasMore: boolean;
  total: number;
  pageSize: number;
}) {
  const href = (p: number) => {
    const next = new URLSearchParams(params);
    if (p > 1) next.set("page", String(p));
    else next.delete("page");
    return next.size ? `${basePath}?${next}` : basePath;
  };
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label="หน้า" className="mt-6 flex items-center justify-center gap-3 text-sm">
      {page > 1 ? (
        <Link href={href(page - 1)} className="rounded-full border border-line bg-surface px-4 py-2 hover:border-ink/30">
          ก่อนหน้า
        </Link>
      ) : null}
      <span className="tabular text-muted">
        หน้า {page} / {Math.max(1, Math.ceil(total / pageSize))}
      </span>
      {hasMore ? (
        <Link href={href(page + 1)} className="rounded-full border border-line bg-surface px-4 py-2 hover:border-ink/30">
          ถัดไป
        </Link>
      ) : null}
    </nav>
  );
}
