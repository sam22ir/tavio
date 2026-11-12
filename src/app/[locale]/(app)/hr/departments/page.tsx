import { getTranslations, setRequestLocale } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { withPageCtx } from '@/core/actions/page-ctx';
import { routing } from '@/i18n/routing';
import { createDepartmentForm } from '@/modules/hr/actions';
import { listDepartments } from '@/modules/hr/service/employees';
import { DepartmentForm } from '@/modules/hr/ui/department-form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/ui/primitives/table';
import { Card } from '@/ui/primitives/card';

export default async function DepartmentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations('hr');
  const result = await withPageCtx((ctx) => listDepartments(ctx));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('department.title')}</h1>
      <DepartmentForm action={createDepartmentForm} />
      {result.ok ? (
        <Card className="gap-4 p-5">
          <Table aria-label={t('department.title')}>
            <TableHeader>
              <TableRow>
                <TableHead isRowHeader>{t('fields.departmentName')}</TableHead>
                <TableHead>{t('fields.active')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.value.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="break-words">{d.name}</TableCell>
                  <TableCell>{d.active ? t('fields.yes') : t('fields.no')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : (
        <p role="alert" className="text-sm text-danger">
          {t('department.error')}
        </p>
      )}
    </div>
  );
}
