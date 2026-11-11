import { Card } from '@/ui/primitives/card';
import { cn } from '@/ui/lib/cn';

/** Dashboard panel: a HeroUI Card, title at the start (optional muted subtitle), optional slot at the end. */
export function DashPanel({
  title,
  subtitle,
  end,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  end?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('min-w-0 gap-4 p-4 sm:p-5', className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {subtitle ? <p className="text-xs text-muted">{subtitle}</p> : null}
        </div>
        {end ? <div className="shrink-0">{end}</div> : null}
      </header>
      {children}
    </Card>
  );
}
