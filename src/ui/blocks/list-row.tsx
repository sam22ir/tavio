import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/ui/lib/cn';
import { TINT, type Tint } from '@/ui/blocks/tint';
import { Avatar, AvatarFallback } from '@/ui/primitives/avatar';

/** Small rounded-square HeroUI Avatar: initials, or an icon when `icon` is given. */
export function SquareAvatar({ text, icon: Icon, tint = 'neutral' }: { text?: string; icon?: LucideIcon; tint?: Tint }) {
  return (
    <Avatar aria-hidden="true" className="size-10 rounded-xl">
      <AvatarFallback className={cn('rounded-xl font-semibold', TINT[tint])}>
        {Icon ? <Icon className="size-4.5" /> : text}
      </AvatarFallback>
    </Avatar>
  );
}

/** One row of a dashboard list panel: square avatar, bold name, muted second line, value block at the end. */
export function ListRow({
  avatar,
  title,
  subtitle,
  end,
  href,
}: {
  avatar: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  end?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      {avatar}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{title}</span>
        {subtitle ? <span className="truncate text-xs text-muted">{subtitle}</span> : null}
      </span>
      {end ? <span className="flex shrink-0 flex-col items-end gap-0.5 text-end text-sm tabular-nums">{end}</span> : null}
    </>
  );
  const cls = 'flex min-h-14 items-center gap-3 rounded-xl p-2';
  return (
    <li>
      {href ? (
        <Link href={href} className={`${cls} transition-colors hover:bg-default/60`}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}
