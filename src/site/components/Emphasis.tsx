/** Titles may carry `*word*` markers from the message files; the markers are dropped and the words stay plain. */
export function Emphasis({ text }: { text: string }) {
  return <>{text.replace(/\*/g, '')}</>;
}
