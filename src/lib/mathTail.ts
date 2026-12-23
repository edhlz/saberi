// What sticks to the end of an inline formula. KaTeX draws a formula as a row of boxes, and a
// browser may break the line beside any box: a full stop, or the rest of a word like
// "n-ésimo", would fall alone onto the next line. So it goes in with the last box, unbreakable;
// between the others a long formula still wraps.

/** Closing punctuation right after a formula, and a hyphenated ending ("$n$-ésimo"). A "!" that
 * opens an image isn't punctuation. */
const TAIL = /^(?:-\p{L}{1,14})?(?:[.,;:?)\]"'”’»…]|!(?!\[))*/u;

export const mathTail = (after: string): string => TAIL.exec(after)?.[0] ?? "";

const BASE = '<span class="katex-base">';
/** .katex-html and .katex, closed. */
const END = "</span></span>";

/** KaTeX's HTML for a formula with `tail` (already escaped) kept on its last box's line. The tail
 * stays out of the formula, which is hidden from screen readers and set in its own face. */
export function withTail(html: string, tail: string): string {
  if (!tail) return html;
  const first = html.indexOf(BASE);
  const last = html.lastIndexOf(BASE);
  // Not a drawn formula (still loading, or one KaTeX couldn't read): text, beside text.
  if (first < 0 || !html.endsWith(END)) return html + tail;
  const open = html.slice(0, first);
  const before = first < last ? html.slice(0, last) + END : "";
  return `${before}<span class="math-end">${open}${html.slice(last)}${tail}</span>`;
}
