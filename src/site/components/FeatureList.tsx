import { RevealItem, RevealList } from './motion/Reveal';

/** Title and sub-line rows, separated by space only. Rows stagger in on scroll. */
export function FeatureList({ items, tone = 'light' }: { items: { title: string; body: string }[]; tone?: 'light' | 'dark' }) {
  return (
    <RevealList className={`s-feature-list ${tone === 'dark' ? 's-night' : ''}`}>
      {items.map((item) => (
        <RevealItem key={item.title}>
          <h3 className="text-[1.125rem] font-semibold">{item.title}</h3>
          {item.body ? <p className="s-body">{item.body}</p> : null}
        </RevealItem>
      ))}
    </RevealList>
  );
}
