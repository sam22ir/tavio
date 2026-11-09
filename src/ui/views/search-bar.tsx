'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { EntityDef, FieldDef, ListQuery } from '@/core/entities/types';
import { toSearchParams } from '@/core/entities/list-query';
import { Button } from '@/ui/primitives/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/ui/primitives/dropdown-menu';
import { Input } from '@/ui/primitives/input';
import { cn } from '@/ui/lib/cn';
import { translateKey } from './format';

const DEBOUNCE_MS = 300;
// 44px touch target on phones, compact on desktop.
const CHIP = 'h-11 min-h-11 shrink-0 gap-1.5 px-3 text-sm font-normal md:h-9 md:min-h-9';

interface SearchBarProps {
  entity: EntityDef;
  query: ListQuery;
}

/** List toolbar: a search box, then one chip per filterable field. Every change goes to the URL, so lists stay shareable. */
export function SearchBar({ entity, query }: SearchBarProps) {
  const t = useTranslations();
  const locale = useLocale() as 'fr' | 'ar' | 'en';
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(query.q ?? '');
  const [syncedQ, setSyncedQ] = useState(query.q ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigate = (next: ListQuery) => {
    const qs = toSearchParams({ ...next, page: 1 }).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Keep the input in sync when the URL's q changes from elsewhere (back/forward).
  const urlQ = query.q ?? '';
  if (urlQ !== syncedQ) {
    setSyncedQ(urlQ);
    setText(urlQ);
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onSearchChange = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      navigate({ ...query, q: value.trim() || undefined });
    }, DEBOUNCE_MS);
  };

  const onFilterChange = (field: string, value: string) => {
    const filters = { ...query.filters };
    if (value) filters[field] = value;
    else delete filters[field];
    navigate({ ...query, filters });
  };

  const filterFields = entity.fields.filter((f) => f.filter && f.type === 'select');
  const activeCount = filterFields.filter((f) => query.filters[f.name]).length;

  const clearFilters = () => {
    const filters = { ...query.filters };
    for (const f of filterFields) delete filters[f.name];
    navigate({ ...query, filters });
  };

  const chip = (field: FieldDef) => {
    const value = query.filters[field.name] ?? '';
    const options = field.options ?? [];
    const chosen = options.find((o) => o.value === value);
    return (
      <DropdownMenu key={field.name}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label={chosen ? `${t(field.label)}: ${translateKey(chosen.label, locale)}` : t(field.label)}
            className={cn(CHIP, chosen && 'border-accent/30 bg-accent-soft text-accent')}
          >
            <span className={chosen ? 'opacity-70' : undefined}>{t(field.label)}</span>
            {chosen ? <span className="font-medium">{translateKey(chosen.label, locale)}</span> : null}
            <ChevronDown aria-hidden="true" className="size-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => onFilterChange(field.name, '')}>
            <span className="flex-1">{t('views.all')}</span>
            {chosen ? null : <Check aria-hidden="true" className="size-4" />}
          </DropdownMenuItem>
          {options.map((opt) => (
            <DropdownMenuItem key={opt.value} onSelect={() => onFilterChange(field.name, opt.value)}>
              <span className="flex-1">{translateKey(opt.label, locale)}</span>
              {opt.value === value ? <Check aria-hidden="true" className="size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative sm:w-64 sm:shrink-0">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input
          type="search"
          role="searchbox"
          aria-label={t('views.search')}
          placeholder={t('views.search')}
          value={text}
          onChange={(e) => onSearchChange(e.target.value)}
          className="rounded-full ps-9 pe-4 md:h-9 md:min-h-9"
        />
      </div>
      {filterFields.length > 0 && (
        <div role="group" aria-label={t('views.filters')} className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
          {filterFields.map(chip)}
          {activeCount > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className={cn(CHIP, 'text-muted')}>
              <X aria-hidden="true" className="size-3.5" />
              {t('views.clear')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
