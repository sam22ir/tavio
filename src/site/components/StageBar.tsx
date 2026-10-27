import { RevealItem, RevealList } from './motion/Reveal';

const TONES = [
  'bg-[#E8EFFC] text-[color:var(--s-ink)]',
  'bg-[#D6E3FA] text-[color:var(--s-ink)]',
  'bg-[#A9C4FF] text-[color:var(--s-ink)]',
  'bg-[var(--s-accent)] text-white',
  'bg-[var(--s-night)] text-white',
];

/**
 * Stages as one bar: equal solid segments, each in its own step of blue, the clause under it.
 * No durations are claimed, so the segments are equal. Order is the list order.
 */
export function StageBar({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <RevealList className="s-bar items-stretch">
      {steps.map((step, i) => (
        <RevealItem key={step.title} className="flex flex-col gap-4">
          <div className={`flex min-h-[10rem] items-start p-5 md:min-h-[16rem] md:p-6 ${TONES[i % TONES.length]}`}>
            <h3 className="s-h3 max-w-[10ch]">{step.title}</h3>
          </div>
          <p className="s-body max-w-[26ch]">{step.body}</p>
        </RevealItem>
      ))}
    </RevealList>
  );
}
