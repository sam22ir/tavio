/**
 * Questions with their answers always open: the question large on the start side, the answer beside it.
 * Pure markup, so it works inside client wrappers too.
 */
export function Faq({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <dl className="flex flex-col gap-14 md:gap-20">
      {items.map((item) => (
        <div key={item.question} className="s-rise grid gap-4 lg:grid-cols-12 lg:gap-10">
          <dt className="s-lead font-semibold lg:col-span-6">{item.question}</dt>
          <dd className="s-body max-w-[46ch] lg:col-span-5 lg:col-start-7">{item.answer}</dd>
        </div>
      ))}
    </dl>
  );
}
