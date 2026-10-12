import type { Locale } from '@/core/ctx';
import type { Cents } from '@/core/money';
import type { AmendmentPrintInput } from './queries';
import { PRINT_CSS } from './print-styles';
import { dirFor, formatDate, money } from './shared';

// Quittance de solde (payoff) and avenant (reschedule or correction). Same print frame as the receipt view.
// ⚠ Legal wording of the avenant and the rebate rule need lawyer and accountant verification.

const L = {
  fr: {
    settlement: 'Quittance de solde', amendment: 'Avenant', contract: 'Contrat', number: 'N°', date: 'Date',
    client: 'Client', reason: 'Motif', receipt: 'Reçu', paid: 'Montant réglé', rebate: 'Remise sur marge non acquise',
    settled: 'Le contrat est soldé. Aucune somme n’est due.', before: 'Avant', after: 'Après',
    balance: 'Solde reporté', extra: 'Marge supplémentaire', newBalance: 'Nouveau solde',
    seq: 'N°', due: 'Échéance', amount: 'Montant', signature: 'Signature', rate: 'Taux', version: 'Version',
  },
  ar: {
    settlement: 'وصل تسوية', amendment: 'ملحق', contract: 'العقد', number: 'الرقم', date: 'التاريخ',
    client: 'الزبون', reason: 'السبب', receipt: 'الإيصال', paid: 'المبلغ المدفوع', rebate: 'تخفيض الهامش غير المكتسب',
    settled: 'تمت تسوية العقد. لا يوجد مبلغ مستحق.', before: 'قبل', after: 'بعد',
    balance: 'الرصيد المرحل', extra: 'هامش إضافي', newBalance: 'الرصيد الجديد',
    seq: 'الرقم', due: 'تاريخ الاستحقاق', amount: 'المبلغ', signature: 'التوقيع', rate: 'النسبة', version: 'النسخة',
  },
  en: {
    settlement: 'Settlement receipt', amendment: 'Amendment', contract: 'Contract', number: 'No.', date: 'Date',
    client: 'Client', reason: 'Reason', receipt: 'Receipt', paid: 'Amount settled', rebate: 'Rebate on unearned markup',
    settled: 'The contract is settled. Nothing is due.', before: 'Before', after: 'After',
    balance: 'Balance carried', extra: 'Extra markup', newBalance: 'New balance',
    seq: 'No.', due: 'Due date', amount: 'Amount', signature: 'Signature', rate: 'Rate', version: 'Version',
  },
} as const;

type Strings = (typeof L)[keyof typeof L];

function str(v: unknown): string {
  return v === undefined || v === null ? '—' : String(v);
}

function cents(v: unknown, locale: Locale): string {
  return v === undefined || v === null ? '—' : money(BigInt(String(v)) as Cents, locale);
}

export function AmendmentView({ input }: { input: AmendmentPrintInput }) {
  const t: Strings = L[input.locale];
  const { company, partner, after } = input;
  const isSettlement = input.type === 'payoff';
  const schedule = Array.isArray(after.installments)
    ? (after.installments as { seq: number; dueDate: string; amountCents: string }[])
    : [];

  return (
    <div dir={dirFor(input.locale)} className="receipt print-area mx-auto max-w-[190mm] bg-white p-4 text-black">
      <style>{PRINT_CSS}</style>
      <div className="head flex justify-between gap-3 border-b-2 border-black pb-2">
        <div>
          <h1 className="text-lg font-semibold">{company.legalName}</h1>
          {/* ⚠ needs accountant/lawyer verification */}
          <div>NIF: {company.nif ?? '—'} · RC: {company.rc ?? '—'}</div>
        </div>
        <div className="text-end">
          <div><strong>{isSettlement ? t.settlement : t.amendment}</strong></div>
          <div>{t.contract} {input.contractReference}</div>
          <div>{t.date}: {formatDate(input.occurredAt, input.locale)}</div>
          {input.receiptNumber ? <div>{t.receipt} {input.receiptNumber}</div> : null}
        </div>
      </div>
      <div className="mt-3"><strong>{t.client}:</strong> {partner.name}</div>
      <div className="mt-1"><strong>{t.reason}:</strong> {input.reason}</div>

      {isSettlement ? (
        <>
          <table className="mt-4 w-full text-start">
            <tbody>
              <tr><th className="text-start">{t.paid}</th><td>{cents(after.amountPaidCents, input.locale)}</td></tr>
              <tr><th className="text-start">{t.rebate}</th><td>{cents(after.rebateCents, input.locale)}</td></tr>
            </tbody>
          </table>
          <p className="mt-4">{t.settled}</p>
        </>
      ) : (
        <>
          <table className="mt-4 w-full text-start">
            <tbody>
              <tr><th className="text-start">{t.balance}</th><td>{cents(after.balanceCents, input.locale)}</td></tr>
              <tr><th className="text-start">{t.rate}</th><td>{str(after.extraMarkupRate)}%</td></tr>
              <tr><th className="text-start">{t.extra}</th><td>{cents(after.extraMarkupCents, input.locale)}</td></tr>
              <tr><th className="text-start">{t.newBalance}</th><td>{cents(after.newBalanceCents, input.locale)}</td></tr>
              <tr><th className="text-start">{t.version}</th><td>{str(after.version)}</td></tr>
            </tbody>
          </table>
          <table className="mt-4 w-full border-collapse text-start">
            <thead>
              <tr>
                <th className="border border-black p-1 text-start">{t.seq}</th>
                <th className="border border-black p-1 text-start">{t.due}</th>
                <th className="border border-black p-1 text-end">{t.amount}</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((line) => (
                <tr key={line.seq}>
                  <td className="border border-black p-1">{line.seq}</td>
                  <td className="border border-black p-1" dir="ltr">{line.dueDate}</td>
                  <td className="border border-black p-1 text-end">{cents(line.amountCents, input.locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <div className="sig mt-10 text-center"><div className="border-t border-black pt-1">{t.signature}</div></div>
    </div>
  );
}
