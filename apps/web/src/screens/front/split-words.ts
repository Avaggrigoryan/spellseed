export interface Piece {
  text: string;
  /** Spaces and punctuation are pieces too, so that the text can be put together again. */
  isWord: boolean;
}

// Letters and marks; an apostrophe, hyphen or modifier only between letters.
const WORD = /[\p{L}\p{M}]+(?:['’‐-][\p{L}\p{M}]+)*/gu;

/** Splits a sample text for display. Projects use the exact rules in core instead. */
export function splitWords(text: string): Piece[] {
  const pieces: Piece[] = [];
  let last = 0;
  for (const match of text.matchAll(WORD)) {
    if (match.index > last) pieces.push({ text: text.slice(last, match.index), isWord: false });
    pieces.push({ text: match[0], isWord: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last), isWord: false });
  return pieces;
}
