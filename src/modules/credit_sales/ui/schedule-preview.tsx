import { formatDzd, type Cents } from '@/core/money';
import type { Locale } from '@/core/ctx';
import type { ScheduleLine } from '../service/schedule';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/ui/primitives/table';

interface Props {
  lines: ScheduleLine[];
  locale: Locale;
  labels: { title: string; seq: string; dueDate: string; amount: string; empty: string };
}

/** Presentational list of schedule lines. Pure: the caller computes lines with buildSchedule. */
export function SchedulePreview({ lines, locale, labels }: Props) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted">{labels.empty}</p>;
  }
  return (
    <Table aria-label={labels.title}>
      <TableHeader>
        <TableRow>
          <TableHead isRowHeader>{labels.seq}</TableHead>
          <TableHead>{labels.dueDate}</TableHead>
          <TableHead className="text-end">{labels.amount}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((l) => (
          <TableRow key={l.seq}>
            <TableCell>{l.seq}</TableCell>
            <TableCell dir="ltr">{l.dueDate}</TableCell>
            <TableCell className="text-end">{formatDzd(l.amountCents as Cents, locale)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
