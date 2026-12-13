import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { buildQueryString, cn } from '@/lib/utils';

interface PaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
  params?: Record<string, string | undefined>;
  labels: { prev: string; next: string; pageOf: string };
  className?: string;
}

function pageWindow(page: number, totalPages: number): number[] {
  const pages = new Set<number>([1, totalPages, page]);
  for (let offset = -1; offset <= 1; offset += 1) {
    const candidate = page + offset;
    if (candidate >= 1 && candidate <= totalPages) pages.add(candidate);
  }
  return [...pages].sort((a, b) => a - b);
}

export function Pagination({
  page,
  totalPages,
  basePath,
  params = {},
  labels,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const hrefFor = (target: number): string =>
    `${basePath}${buildQueryString({ ...params, page: target === 1 ? undefined : String(target) })}`;

  const pages = pageWindow(page, totalPages);

  return (
    <nav aria-label={labels.pageOf} className={cn('flex flex-wrap items-center justify-center gap-1.5', className)}>
      <Link
        href={hrefFor(Math.max(1, page - 1))}
        aria-disabled={page === 1}
        tabIndex={page === 1 ? -1 : undefined}
        className={cn(
          'inline-flex h-9 items-center gap-1 rounded-md border border-input px-3 text-sm transition-colors hover:bg-secondary',
          page === 1 && 'pointer-events-none opacity-50',
        )}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">{labels.prev}</span>
      </Link>

      {pages.map((target, index) => {
        const previous = pages[index - 1];
        const showEllipsis = previous !== undefined && target - previous > 1;

        return (
          <span key={target} className="flex items-center gap-1.5">
            {showEllipsis ? <span className="px-1 text-sm text-muted-foreground">…</span> : null}
            <Link
              href={hrefFor(target)}
              aria-current={target === page ? 'page' : undefined}
              className={cn(
                'inline-flex h-9 min-w-9 items-center justify-center rounded-md border px-2.5 text-sm transition-colors',
                target === page
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input hover:bg-secondary',
              )}
            >
              {target}
            </Link>
          </span>
        );
      })}

      <Link
        href={hrefFor(Math.min(totalPages, page + 1))}
        aria-disabled={page === totalPages}
        tabIndex={page === totalPages ? -1 : undefined}
        className={cn(
          'inline-flex h-9 items-center gap-1 rounded-md border border-input px-3 text-sm transition-colors hover:bg-secondary',
          page === totalPages && 'pointer-events-none opacity-50',
        )}
      >
        <span className="hidden sm:inline">{labels.next}</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </nav>
  );
}
