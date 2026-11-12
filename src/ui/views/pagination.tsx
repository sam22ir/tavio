'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Pagination as HeroPagination } from '@heroui/react';
import type { ListQuery } from '@/core/entities/types';
import { toSearchParams } from '@/core/entities/list-query';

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

/** List footer on HeroUI's Pagination: which rows are showing out of the total, then previous / page / next. Buttons navigate to the same URLs (page in the query string). */
export function Pagination({ basePath, query, total }: PaginationProps) {
  const t = useTranslations();
  const router = useRouter();
  const pageCount = Math.max(1, Math.ceil(total / query.pageSize));
  const current = Math.min(query.page, pageCount);
  const hasPrev = current > 1;
  const hasNext = current < pageCount;
  const from = total === 0 ? 0 : (current - 1) * query.pageSize + 1;
  const to = Math.min(current * query.pageSize, total);
  const go = (page: number) => router.push(hrefFor(basePath, query, page));

  return (
    <HeroPagination aria-label={t('views.page')} size="sm" className="flex-row! justify-between gap-3">
      <HeroPagination.Summary className="self-center! tabular-nums">{total === 0 ? null : t('views.range', { from, to, total })}</HeroPagination.Summary>
      <HeroPagination.Content className="items-center gap-2 self-center!">
        <HeroPagination.Item>
          <HeroPagination.Previous aria-label={t('views.prev')} isDisabled={!hasPrev} onPress={() => go(current - 1)}>
            <HeroPagination.PreviousIcon />
          </HeroPagination.Previous>
        </HeroPagination.Item>
        <HeroPagination.Item className="text-sm tabular-nums text-muted">
          {t('views.page')} {current} / {pageCount}
        </HeroPagination.Item>
        <HeroPagination.Item>
          <HeroPagination.Next aria-label={t('views.next')} isDisabled={!hasNext} onPress={() => go(current + 1)}>
            <HeroPagination.NextIcon />
          </HeroPagination.Next>
        </HeroPagination.Item>
      </HeroPagination.Content>
    </HeroPagination>
  );
}
