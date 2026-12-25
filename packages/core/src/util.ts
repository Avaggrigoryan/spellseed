/** Small helpers with no locale, clock or randomness hidden inside. */

/** Orders by Unicode code point, so the result is the same on every machine. */
export function compareWords(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    let x = a.charCodeAt(i);
    let y = b.charCodeAt(i);
    if (x === y) continue;
    // Surrogates sort above the rest of the BMP, as code points do.
    if (x >= 0xd800 && y >= 0xd800) {
      x = x >= 0xe000 ? x - 0x800 : x + 0x2000;
      y = y >= 0xe000 ? y - 0x800 : y + 0x2000;
    }
    return x - y;
  }
  return a.length - b.length;
}

/** Seeded generator (mulberry32). Returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Casing = 'default' | 'turkic' | 'none';

export function lowerCase(text: string, casing: Casing): string {
  if (casing === 'none') return text;
  return casing === 'turkic' ? text.toLocaleLowerCase('tr') : text.toLowerCase();
}

export function upperCase(text: string, casing: Casing): string {
  if (casing === 'none') return text;
  return casing === 'turkic' ? text.toLocaleUpperCase('tr') : text.toUpperCase();
}

/** First character upper case, the rest untouched. */
export function titleCase(text: string, casing: Casing): string {
  const first = [...text][0];
  return first === undefined ? text : upperCase(first, casing) + text.slice(first.length);
}

/** Made when it is needed: a browser without it must get as far as saying so. */
let segmenter: Intl.Segmenter | undefined;

/** Splits into what readers see as single characters: a letter with its accents stays whole. */
export function characters(text: string): string[] {
  // Fast path: nothing here can combine.
  if (/^[\u0020-\u024f]*$/.test(text)) return text.split('');
  segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), (s) => s.segment);
}
