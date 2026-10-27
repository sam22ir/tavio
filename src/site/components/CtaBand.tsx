import { CtaLink } from './CtaLink';
import { Emphasis } from './Emphasis';
import type { SiteAction } from './types';

/**
 * Full-bleed closing section (do not wrap in Section): the page flips to the Revora blue field. Headline up top on the start side,
 * the supporting sentence and the action level at the bottom.
 */
export function CtaBand({ title, body, primary, secondary }: {
  title: string;
  body?: string;
  primary: SiteAction;
  secondary?: SiteAction;
}) {
  return (
    <section className="s-blue">
     <div className="s-wrap flex min-h-[70svh] flex-col justify-between gap-16 py-16 md:py-24">
      <h2 className="s-h2">
        <Emphasis text={title} />
      </h2>
      <div className="grid items-end gap-8 md:grid-cols-12">
        {body ? <p className="s-lead max-w-[36ch] md:col-span-6">{body}</p> : null}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 md:col-span-5 md:col-start-7 md:justify-end">
          <CtaLink href={primary.href} label={primary.label} variant="accent" />
          {secondary ? <CtaLink href={secondary.href} label={secondary.label} variant="light" arrow={false} className="!text-white" /> : null}
        </div>
      </div>
     </div>
    </section>
  );
}
