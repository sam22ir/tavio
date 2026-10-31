import Link from 'next/link';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { can } from '@/core/perms';
import { parseListQuery } from '@/core/entities/list-query';
import { routing } from '@/i18n/routing';
import { employeeEntity } from '@/modules/hr/entities';
import { listEmployees } from '@/modules/hr/service/employees';
import { listTeamNotInHr } from '@/modules/hr/service/team-sync';
import { addTeamToHrForm } from '@/modules/hr/actions';
import { Button } from '@/ui/primitives/button';
import { buttonVariants } from '@/ui/primitives/button';
import { DataList } from '@/ui/views/data-list';
import { cn } from '@/ui/lib/cn';

export default async function EmployeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const query = parseListQuery(await searchParams, employeeEntity);
  const data = await withPageCtx(async (ctx) => {
    const list = await listEmployees(ctx, query);
    const team = can(ctx.perms, 'hr.employee.write') ? await listTeamNotInHr(ctx) : null;
    return { list, team: team?.ok ? team.value : [] };
  });
  const result = data.list;
  const notInHr = data.team;
  const t = await getTranslations('hr');
  const currentLocale = await getLocale();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('employee.title')}</h1>
      {notInHr.length > 0 ? (
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-primary/30 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-semibold">{t('employee.unlinked_title', { count: notInHr.length })}</h2>
              <p className="text-sm text-muted">{t('employee.unlinked_hint')}</p>
            </div>
            <form action={addTeamToHrForm}>
              {notInHr.map((m) => (
                <input key={m.userId} type="hidden" name="userIds" value={m.userId} />
              ))}
              <Button type="submit" className="min-h-11">
                {t('employee.add_all')}
              </Button>
            </form>
          </div>
          <ul className="flex flex-col divide-y divide-separator text-sm">
            {notInHr.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{m.name}</span>{' '}
                  <span dir="ltr" className="text-muted">{m.email}</span>
                </span>
                <form action={addTeamToHrForm}>
                  <input type="hidden" name="userIds" value={m.userId} />
                  <Button type="submit" size="sm" variant="outline" className="min-h-11">
                    {t('employee.add_one')}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {result.ok ? (
        <DataList
          entity={employeeEntity}
          result={result.value}
          query={query}
          basePath={`/${currentLocale}/hr/employees`}
          rowHref={(row) => `/${currentLocale}/hr/employees/${row.id}`}
          actions={
            <Link href={`/${currentLocale}/hr/employees/new`} className={cn(buttonVariants())}>
              {t('employee.new')}
            </Link>
          }
        />
      ) : (
        <p role="alert" className="text-sm text-danger">
          {t('employee.error')}
        </p>
      )}
    </div>
  );
}
