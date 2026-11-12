import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { withPageCtx } from '@/core/actions/page-ctx';
import { formatDzd } from '@/core/money';
import { centsToDecimal } from '@/core/io';
import { ensureDefaults, listAccounts, listJournals } from '@/modules/accounting/service/chart';
import { getEntry } from '@/modules/accounting/service/entries';
import { DraftEntryForm } from '@/modules/accounting/ui/draft-entry-form';
import { ReverseButton } from '@/modules/accounting/ui/reverse-button';
import { Chatter } from '@/modules/chatter/ui/chatter';
import { PlainTable, PlainTableHeader, PlainTableBody, PlainTableRow, PlainTableHead, PlainTableCell } from '@/ui/primitives/plain-table';
import { Card } from '@/ui/primitives/card';

export default async function EntryDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations('accounting');

  const res = await withPageCtx((ctx) => getEntry(ctx, id));
  if (!res.ok) notFound();
  const { entry, journalCode, journalName, lines } = res.value;

  if (entry.state === 'draft') {
    const editor = await withPageCtx(async (ctx) => {
      await ensureDefaults(ctx);
      const accs = await listAccounts(ctx, { page: 1, pageSize: 100, filters: {} });
      return { accounts: accs.rows.filter((a) => !a.archived), journals: await listJournals(ctx), lines: await getEntry(ctx, id) };
    });
    const fullLines = editor.lines.ok ? editor.lines.value.lines : [];
    return (
      <section className="flex flex-col gap-6">
        <h1 className="font-mono text-2xl font-semibold">{t('entries.draftTitle')}</h1>
        <DraftEntryForm
          accounts={editor.accounts.map((a) => ({ code: a.code, name: a.name }))}
          journals={editor.journals.map((j) => ({ code: j.code, name: j.name }))}
          draft={{
            id: entry.id,
            journalCode,
            date: entry.date,
            ref: entry.ref ?? '',
            lines: fullLines.map((l, i) => ({
              key: i + 1,
              accountCode: l.accountCode,
              label: l.label ?? '',
              debit: centsToDecimal(l.debitCents) ?? '',
              credit: centsToDecimal(l.creditCents) ?? '',
            })),
          }}
        />
      </section>
    );
  }
  const fmt = (c: bigint) => formatDzd(c, locale as 'fr' | 'ar' | 'en');
  const totalDebit = lines.reduce((s, l) => s + l.debitCents, BigInt(0));
  const totalCredit = lines.reduce((s, l) => s + l.creditCents, BigInt(0));
  const canReverse = entry.state === 'posted' && !entry.reversedById;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-mono text-2xl font-semibold">{entry.number}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full border px-2 py-0.5">{t(`options.state.${entry.state}`)}</span>
            <span>{`${journalCode} · ${journalName}`}</span>
            <span className="tabular-nums">{entry.date}</span>
            {entry.ref ? <span>{entry.ref}</span> : null}
          </div>
        </div>
        {canReverse ? <ReverseButton entryId={entry.id} /> : null}
      </header>

        <Card className="gap-4 p-5">
          <div className="overflow-x-auto">
            <PlainTable aria-label={t('entries.draftTitle')}>
              <PlainTableHeader>
                <PlainTableRow>
                  <PlainTableHead>{t('fields.account')}</PlainTableHead>
                  <PlainTableHead>{t('fields.partner')}</PlainTableHead>
                  <PlainTableHead>{t('fields.label')}</PlainTableHead>
                  <PlainTableHead className="text-end">{t('fields.debit')}</PlainTableHead>
                  <PlainTableHead className="text-end">{t('fields.credit')}</PlainTableHead>
                </PlainTableRow>
              </PlainTableHeader>
              <PlainTableBody>
                {lines.map((l) => (
                  <PlainTableRow key={l.id}>
                    <PlainTableCell className="font-mono">{`${l.accountCode} · ${l.accountName}`}</PlainTableCell>
                    <PlainTableCell>{l.partnerName ?? '—'}</PlainTableCell>
                    <PlainTableCell>{l.label ?? ''}</PlainTableCell>
                    <PlainTableCell className="text-end tabular-nums">{l.debitCents > BigInt(0) ? fmt(l.debitCents) : ''}</PlainTableCell>
                    <PlainTableCell className="text-end tabular-nums">{l.creditCents > BigInt(0) ? fmt(l.creditCents) : ''}</PlainTableCell>
                  </PlainTableRow>
                ))}
                <PlainTableRow className="font-semibold">
                  <PlainTableCell colSpan={3}>{t('detail.total')}</PlainTableCell>
                  <PlainTableCell className="text-end tabular-nums">{fmt(totalDebit)}</PlainTableCell>
                  <PlainTableCell className="text-end tabular-nums">{fmt(totalCredit)}</PlainTableCell>
                </PlainTableRow>
              </PlainTableBody>
            </PlainTable>
          </div>
        </Card>

      <Chatter entity="accounting.journal_entry" recordId={entry.id} />
    </section>
  );
}
