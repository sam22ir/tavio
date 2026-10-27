import type { ReactNode } from 'react';
import { Emphasis } from './Emphasis';

/**
 * Page-top title block: the h1 at poster size on the left, the supporting sentence and actions answering
 * on the far side of the grid. The old small label (`eyebrow`) is dropped.
 */
export function PageHero({
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <section className="pb-4 pt-12 md:pt-20">
      <div className="s-wrap flex flex-col gap-10">
        <h1 className={`${title.length > 34 ? 's-h2' : 's-h1'} s-load`}>
          <Emphasis text={title} />
        </h1>
        {subtitle || actions ? (
          <div className="grid items-start gap-8 md:grid-cols-12">
            {subtitle ? <p className="s-lead s-load max-w-[40ch] md:col-span-6 md:col-start-1" style={{ '--s-delay': '0.12s' } as React.CSSProperties}>{subtitle}</p> : null}
            {actions ? <div className="s-load flex flex-wrap items-center gap-x-6 gap-y-3 md:col-span-5 md:col-start-7 md:justify-end" style={{ '--s-delay': '0.24s' } as React.CSSProperties}>{actions}</div> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
