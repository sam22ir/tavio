import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ListQuery } from '@/core/entities/types';
import { toSearchParams } from '@/core/entities/list-query';
import { buttonVariants } from '@/ui/primitives/button';
import { cn } from '@/ui/lib/cn';

interface PaginationProps {
  basePath: string;
  query: ListQuery;
  total: number;
}

function hrefFor(basePath: string, query: ListQuery, page: number): string {
  const params = toSearchParams({ ...query, page });
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** List footer: which rows are showing out of the total, then previous / page / next. */
export function Pagination({ basePath, query, total }: PaginationProps) {
  const t = useTranslations();
  const pageCount = Math.max(1, Math.ceil(total / query.pageSize));
  const current = Math.min(query.page, pageCount);
  const hasPrev = current > 1;
  const hasNext = current < pageCount;
  const from = total === 0 ? 0 : (current - 1) * query.pageSize + 1;
  const to = Math.min(current * query.pageSize, total);

  const linkClass = (enabled: boolean) =>
    cn(buttonVariants({ variant: 'outline', size: 'icon-sm' }), 'md:size-9', !enabled && 'pointer-events-none opacity-40');

  return (
    <nav aria-label={t('views.page')} className="flex items-center justify-between gap-3 text-sm text-muted">
      <span className="tabular-nums">{total === 0 ? null : t('views.range', { from, to, total })}</span>
      <div className="flex items-center gap-2">
        <Link
          href={hrefFor(basePath, query, current - 1)}
          aria-label={t('views.prev')}
          title={t('views.prev')}
          aria-disabled={!hasPrev}
          tabIndex={hasPrev ? undefined : -1}
          className={linkClass(hasPrev)}
        >
          <ChevronLeft aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        </Link>
        <span className="tabular-nums">
          {t('views.page')} {current} / {pageCount}
        </span>
        <Link
          href={hrefFor(basePath, query, current + 1)}
          aria-label={t('views.next')}
          title={t('views.next')}
          aria-disabled={!hasNext}
          tabIndex={hasNext ? undefined : -1}
          className={linkClass(hasNext)}
        >
          <ChevronRight aria-hidden="true" className="size-4 rtl:-scale-x-100" />
        </Link>
      </div>
    </nav>
  );
}
