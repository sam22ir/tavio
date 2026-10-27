import type { ReactNode } from 'react';
import { cn } from '@/ui/lib/cn';
import { Emphasis } from './Emphasis';
import { Reveal } from './motion/Reveal';

/**
 * Page section wrapper on the site frame: one pair of outer margins, 120px+ between sections on desktop.
 * `muted` is a flat step in tone; `night` is the deep blue field.
 */
export function Section({
  id,
  tone = 'default',
  className,
  children,
}: {
  id?: string;
  tone?: 'default' | 'muted' | 'night';
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        'overflow-x-clip py-20 md:py-36',
        tone === 'muted' && 's-tone',
        tone === 'night' && 's-night',
        className,
      )}
    >
      <div className="s-wrap min-w-0">
        <Reveal>{children}</Reveal>
      </div>
    </section>
  );
}

/** Section headline with an optional supporting sentence. Left aligned, never above a label. */
export function SectionHeading({ title, body, as: Tag = 'h2' }: { title: string; body?: string; as?: 'h1' | 'h2' }) {
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Tag className="s-h2">
        <Emphasis text={title} />
      </Tag>
      {body ? <p className="s-body max-w-[60ch]">{body}</p> : null}
    </div>
  );
}
