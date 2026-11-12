import Link from 'next/link';
import { setRequestLocale, getTranslations } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import type { Locale } from '@/core/ctx';
import { withTenant } from '@/core/db/tenant';
import { listOutboundMessages } from '@/core/messaging/service';
import { routing } from '@/i18n/routing';
import { loadShell } from '@/ui/shell/load-shell';
import { formatDate } from '@/modules/credit_sales/print/shared';
import { Card } from '@/ui/primitives/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/primitives/select';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

const PAGE_SIZE = 50;
const STATES = ['all', 'queued', 'sent', 'failed', 'manual'] as const;
const CHANNELS = ['all', 'email', 'whatsapp'] as const;

export default async function MessagesLogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ state?: string; channel?: string; page?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;
  const state = (STATES as readonly string[]).includes(sp.state ?? '') ? sp.state! : 'all';
  const channel = (CHANNELS as readonly string[]).includes(sp.channel ?? '') ? sp.channel! : 'all';
  const page = Math.max(1, Number(sp.page ?? '1') || 1);

  const shell = await loadShell(locale as Locale);
  const t = await getTranslations('messaging.log');
  const res = await withTenant(shell.tenant, (ctx) =>
    listOutboundMessages(ctx, { state: state === 'all' ? undefined : state, channel: channel === 'all' ? undefined : channel, page, pageSize: PAGE_SIZE }),
  );

  const base = `/${locale}/settings/messages`;
  const qs = (over: Record<string, string>) => {
    const p = new URLSearchParams({ state, channel, page: String(page), ...over });
    return `${base}?${p.toString()}`;
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="w-52">
          <Select name="state" label={t('filter')} defaultValue={state}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATES.map((s) => <SelectItem key={s} value={s}>{t(`state.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="w-52">
          <Select name="channel" aria-label={t('filter')} defaultValue={channel}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {CHANNELS.map((c) => <SelectItem key={c} value={c}>{t(`channel.${c}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <button type="submit" className="h-11 rounded-2xl border border-separator px-4 text-sm">{t('filter')}</button>
      </form>

      {!res.ok ? (
        <p className="text-sm text-danger">{res.error.message}</p>
      ) : res.value.rows.length === 0 ? (
        <p className="text-sm text-muted">{t('empty')}</p>
      ) : (
        <>
          <p className="text-xs text-muted">{t('total', { count: res.value.total })}</p>
          <Card className="gap-4 p-5">
              <div className="overflow-x-auto">
                <Table aria-label={t('title')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead isRowHeader>{t('created')}</TableHead>
                      <TableHead>{t('to')}</TableHead>
                      <TableHead>{t('subject')}</TableHead>
                      <TableHead>{t('template')}</TableHead>
                      <TableHead>{t('status')}</TableHead>
                      <TableHead>{t('attempts')}</TableHead>
                      <TableHead>{t('error')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {res.value.rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap">{formatDate(r.createdAt, locale as Locale)}</TableCell>
                        <TableCell className="break-all">{r.toAddress}</TableCell>
                        <TableCell><span dir="auto" className="block">{r.subject}</span></TableCell>
                        <TableCell>{r.templateKey ?? '—'}</TableCell>
                        <TableCell>
                          {t(`state.${r.state}`)}
                          {r.state === 'manual' && r.waUrl ? (
                            <a href={r.waUrl} target="_blank" rel="noopener noreferrer" className="ms-2 underline">{t('openWa')}</a>
                          ) : null}
                        </TableCell>
                        <TableCell>{r.attempts}</TableCell>
                        <TableCell className="text-danger">{r.state === 'failed' || r.lastError ? r.lastError : ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
          </Card>
          <div className="flex gap-3 text-sm">
            {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="underline">{t('prev')}</Link> : null}
            {page * PAGE_SIZE < res.value.total ? <Link href={qs({ page: String(page + 1) })} className="underline">{t('next')}</Link> : null}
          </div>
        </>
      )}
    </section>
  );
}
