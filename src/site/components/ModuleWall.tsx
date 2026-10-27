import Link from 'next/link';
import { RevealItem, RevealList } from './motion/Reveal';

/** Every module as a large linked word, running on like a sentence of its own. */
export function ModuleWall({ items }: { items: { title: string; href: string }[] }) {
  return (
    <RevealList className="flex flex-wrap gap-x-8 gap-y-3 s-big">
      {items.map((item) => (
        <RevealItem key={item.href}>
          <Link href={item.href} className="transition-colors duration-300 hover:text-[color:var(--s-accent)] hover:underline hover:decoration-4 hover:underline-offset-8">
            {item.title}
          </Link>
        </RevealItem>
      ))}
    </RevealList>
  );
}
