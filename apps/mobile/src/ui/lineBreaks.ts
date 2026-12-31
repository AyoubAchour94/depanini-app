import type { TextStyle } from 'react-native';

/**
 * What reads as one thing and so stays on one line: a price with its currency
 * ("85 TND"), and a word with the punctuation French puts a space before
 * ("remarqué ?"). Only what is drawn is held together (`Text` does it): messages,
 * labels, shared and copied text keep ordinary spaces.
 */
const UNIT = /(?:\d+(?:[.,]\d+)? TND|[^\s]+(?= [?!:;»]))(?: [?!:;»])?/g;

/**
 * For web, where a non-breaking space would be copied with the text: a box of its
 * own moves to the next line whole, and wraps inside only when no line can hold it.
 */
export const oneBox = { display: 'inline-block', maxWidth: '100%' } as object as TextStyle;

/** Text where nothing may break is joined by these, to lay it out as one word. */
export const unbroken = (text: string) => text.replace(/ /g, '\u00a0');

/** `text` with non-breaking spaces inside its units. For Android and iOS. */
export const keepTogether = (text: string) => text.replace(UNIT, unbroken);

/** `text` cut into its units (the odd places) and what is around them (the even ones). */
export function splitUnits(text: string): string[] {
  const parts: string[] = [];
  let end = 0;
  for (const match of text.matchAll(UNIT)) {
    parts.push(text.slice(end, match.index), match[0]);
    end = match.index + match[0].length;
  }
  parts.push(text.slice(end));
  return parts;
}

/**
 * The words of `text`, for `WidestWord`: cut where a line may break, so a unit is
 * one word. `\s` alone would also cut at the non-breaking spaces.
 */
export const wordsOf = (text: string) =>
  keepTogether(text)
    .split(/[^\S\u00a0\u202f]+/)
    .filter(Boolean);
