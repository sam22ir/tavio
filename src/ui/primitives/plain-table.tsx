import * as React from 'react';
import { cn } from '@/ui/lib/cn';

/**
 * Plain `<table>` primitives styled with HeroUI's Table classes (`table-root--secondary`, `table__*` from @heroui/styles),
 * so they look identical to the HeroUI Table. Use them only where a real HeroUI Table cannot express the layout,
 * i.e. merged cells (colSpan/rowSpan) such as a totals row. Everything else uses `./table`.
 */
function PlainTable({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <div data-slot="table" className="table-root table-root--secondary px-2 pb-2">
      <div className="table__scroll-container">
        <table className={cn('table__content', className)} {...props} />
      </div>
    </div>
  );
}

function PlainTableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead className={cn('table__header', className)} {...props} />;
}

function PlainTableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody className={cn('table__body', className)} {...props} />;
}

function PlainTableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr className={cn('table__row', className)} {...props} />;
}

function PlainTableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return <th className={cn('table__column whitespace-nowrap', className)} {...props} />;
}

function PlainTableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return <td className={cn('table__cell tabular-nums', className)} {...props} />;
}

export { PlainTable, PlainTableHeader, PlainTableBody, PlainTableRow, PlainTableHead, PlainTableCell };
