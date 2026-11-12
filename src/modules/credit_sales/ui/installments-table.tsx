import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import type { InstallmentStatus } from '../service/contracts';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

export interface InstallmentRow {
  id: string;
  seq: number;
  dueDate: string;
  amountCents: bigint;
  paidCents: bigint;
  status: InstallmentStatus;
}

const STATUS_CLASS: Record<InstallmentStatus, string> = {
  upcoming: 'bg-default text-muted',
  partial: 'bg-tint-warning text-tint-warning-fg',
  paid: 'bg-tint-success text-tint-success-fg',
  late: 'bg-tint-danger text-tint-danger-fg',
};

interface Props {
  rows: InstallmentRow[];
  locale: Locale;
  labels: {
    title: string;
    seq: string;
    dueDate: string;
    amount: string;
    paid: string;
    statusHeader: string;
    status: Record<InstallmentStatus, string>;
    empty: string;
  };
}

export function InstallmentsTable({ rows, locale, labels }: Props) {
  if (rows.length === 0) return <p className="text-sm text-muted">{labels.empty}</p>;
  return (
    <Table aria-label={labels.title}>
      <TableHeader>
        <TableRow>
          <TableHead isRowHeader>{labels.seq}</TableHead>
          <TableHead>{labels.dueDate}</TableHead>
          <TableHead className="text-end">{labels.amount}</TableHead>
          <TableHead className="text-end">{labels.paid}</TableHead>
          <TableHead>{labels.statusHeader}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell>{r.seq}</TableCell>
            <TableCell dir="ltr">{r.dueDate}</TableCell>
            <TableCell className="text-end">{formatDzd(r.amountCents as Cents, locale)}</TableCell>
            <TableCell className="text-end">{formatDzd(r.paidCents as Cents, locale)}</TableCell>
            <TableCell>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}>
                {labels.status[r.status]}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
