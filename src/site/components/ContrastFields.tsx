import { RevealItem, RevealList } from './motion/Reveal';

/**
 * Without and with: two flat fields side by side. The first is a step of cream, the second the Revora blue.
 * Mobile: stacked. The lists are the page's own words, set large.
 */
export function ContrastFields({
  before,
  after,
  beforeLabel,
  afterLabel,
}: {
  before: string[];
  after: string[];
  beforeLabel: string;
  afterLabel: string;
}) {
  return (
    <div className="grid gap-1.5 md:grid-cols-2">
      <div className="s-tone flex min-h-[30rem] flex-col gap-10 p-6 md:p-10">
        <h3 className="s-h3 max-w-[16ch]">{beforeLabel}</h3>
        <RevealList className="mt-auto flex flex-col gap-4 s-lead">
          {before.map((text) => (
            <RevealItem key={text}>{text}</RevealItem>
          ))}
        </RevealList>
      </div>
      <div className="s-blue flex min-h-[30rem] flex-col gap-10 p-6 md:p-10">
        <h3 className="s-h3 max-w-[16ch]">{afterLabel}</h3>
        <RevealList className="mt-auto flex flex-col gap-4 s-lead">
          {after.map((text) => (
            <RevealItem key={text}>{text}</RevealItem>
          ))}
        </RevealList>
      </div>
    </div>
  );
}
