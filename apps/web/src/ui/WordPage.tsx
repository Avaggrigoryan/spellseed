import './word-page.css';

interface Props {
  /** Words on the page. */
  words?: number;
  /** How many of them are underlined. */
  underlined: number;
  /** What the drawing shows, for those who do not see it. */
  label: string;
}

const WIDTH = 100;
const LINE = 5;
const GAP = 1.3;

interface Word {
  x: number;
  y: number;
  length: number;
}

/** Sets words of changing length line by line. The same every time: no chance involved. */
function layOut(words: number): Word[] {
  const placed: Word[] = [];
  let x = 0;
  let y = 0;
  for (let index = 0; index < words; index++) {
    // Steps through the lengths 2.2 to 7 without a pattern that the eye would catch.
    const length = 2.2 + ((index * 5 + ((index * index) >> 3)) % 13) * 0.4;
    if (x + length > WIDTH) {
      x = 0;
      y++;
    }
    placed.push({ x, y, length });
    x += length + GAP;
  }
  return placed;
}

/** One wave is this wide. */
const WAVE = 2;

function wave({ x, y, length }: Word): string {
  const periods = Math.max(2, Math.round(length / WAVE));
  const half = length / periods / 2;
  return `M${x} ${y * LINE + 3}q${half / 2}-1.5 ${half} 0${`t${half} 0`.repeat(periods * 2 - 1)}`;
}

/** A printed page seen from too far away to read, with its red squiggles. */
export function WordPage({ words = 250, underlined, label }: Props) {
  const placed = layOut(words);
  const lines = (placed.at(-1)?.y ?? 0) + 1;
  const count = Math.min(words, Math.max(0, Math.round(underlined)));
  const marked = Array.from({ length: count }, (_, index) => {
    // One in each stretch of the page, but not always at the same place in it.
    const at = Math.floor(((index + ((index * 5 + 2) % 7) / 7) * words) / count);
    return placed[at]!;
  });
  return (
    <svg class="word-page" viewBox={`0 0 ${WIDTH} ${lines * LINE}`} role="img" aria-label={label}>
      <path class="word-page-words" d={placed.map(({ x, y, length }) => `M${x} ${y * LINE + 1.2}h${length}`).join('')} />
      <path class="word-page-squiggles" d={marked.map(wave).join('')} />
    </svg>
  );
}
