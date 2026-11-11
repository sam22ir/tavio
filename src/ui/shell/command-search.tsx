'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';
import { Label, ListBox, SearchField } from '@heroui/react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/primitives/dialog';
import { interpretQuery } from '@/modules/ai_features/search/actions';
import type { SearchResponse } from '@/modules/ai_features/search/search';

const OPEN_EVENT = 'revora:search';

/** Opens the command palette from anywhere (the sidebar search button uses it). */
export function openCommandSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/**
 * Command palette (Ctrl+K, the sidebar search button, or its own icon button). Natural-language query, read-only.
 * Mounted once in the top bar; `className` styles or hides its icon button.
 */
export function CommandSearch({ className = '' }: { className?: string }) {
  const t = useTranslations('ai_search');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const seq = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open || query.trim() === '') return;
    const mine = ++seq.current;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const res = await interpretQuery({ q: query });
        if (mine !== seq.current) return;
        if (res.ok) {
          setResponse(res.value);
          setError(null);
        } else {
          setResponse(null);
          setError(res.error.message);
        }
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, open]);

  const visible = open && query.trim() !== '' ? response : null;
  const visibleError = open && query.trim() !== '' ? error : null;

  return (
    <>
      <button type="button" aria-label={t('palette.button')} title={t('palette.button')} className={className} onClick={() => setOpen(true)}>
        <Search aria-hidden="true" className="size-5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('palette.title')}</DialogTitle>
            <DialogDescription>{t('palette.hint')}</DialogDescription>
          </DialogHeader>
          <SearchField autoFocus fullWidth aria-label={t('palette.placeholder')} value={query} onChange={setQuery}>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder={t('palette.placeholder')} />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <div className="flex max-h-80 flex-col gap-1 overflow-y-auto" aria-live="polite">
            {pending ? <p className="text-sm text-muted">{t('palette.searching')}</p> : null}
            {visibleError ? <p className="text-sm text-danger">{visibleError}</p> : null}
            {visible && visible.hits.length === 0 && !visible.href && !pending ? (
              <p className="text-sm text-muted">{t('palette.empty')}</p>
            ) : null}
            {visible && (visible.href || visible.hits.length > 0) ? (
              <ListBox aria-label={t('palette.title')} selectionMode="none" className="w-full p-0">
                {visible.href ? (
                  <ListBox.Item id="go" textValue={t('palette.go')} href={visible.href} onAction={() => setOpen(false)}>
                    <Label className="font-medium text-accent">{t('palette.go')}</Label>
                  </ListBox.Item>
                ) : null}
                {visible.hits.map((hit) => (
                  <ListBox.Item
                    key={`${hit.kind}-${hit.href}`}
                    id={`${hit.kind}-${hit.href}`}
                    textValue={hit.label}
                    href={hit.href}
                    onAction={() => setOpen(false)}
                  >
                    <Label>{hit.label}</Label>
                    <span className="ms-auto text-xs text-muted">{t(`palette.kind.${hit.kind}`)}</span>
                  </ListBox.Item>
                ))}
              </ListBox>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
