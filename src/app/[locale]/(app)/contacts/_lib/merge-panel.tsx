import { getTranslations } from 'next-intl/server';
import { mergePartnersForm } from '@/modules/contacts/actions';
import { Button } from '@/ui/primitives/button';

/** "Fusionner avec…": pick a kept contact, confirm what moves, then merge. Shown to owners and admins only. */
export async function MergePanel({
  mergedId,
  options,
  confirming,
}: {
  mergedId: string;
  options: { value: string; label: string }[];
  confirming: boolean;
}) {
  const t = await getTranslations('contacts.merge');
  const choices = options.filter((o) => o.value !== mergedId);
  if (choices.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 rounded-md border p-4" aria-labelledby="merge-title">
      <h2 id="merge-title" className="font-medium">{t('title')}</h2>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      <form action={mergePartnersForm} className="flex flex-col gap-3">
        <input type="hidden" name="mergedId" value={mergedId} />
        <label className="flex flex-col gap-1 text-sm">
          {t('keep')}
          <select name="keptId" required className="min-h-11 rounded-md border px-3" defaultValue="">
            <option value="" disabled>{t('choose')}</option>
            {choices.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <ul className="list-disc ps-5 text-sm">
          <li>{t('movesInvoices')}</li>
          <li>{t('movesLeads')}</li>
          <li>{t('movesContacts')}</li>
          <li>{t('archivesMerged')}</li>
        </ul>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="confirm" required />
          {t('confirm')}
        </label>
        <Button type="submit" variant="destructive" className="min-h-11 w-fit">{t('submit')}</Button>
      </form>
      {confirming ? <p role="status" className="text-sm">{t('confirmHint')}</p> : null}
    </section>
  );
}
