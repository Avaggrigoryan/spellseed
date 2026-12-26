import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SOURCE = join(import.meta.dirname, '../src');
/** Hears keys and presses, moves the keyboard, opens a dialog, scrolls. What a function given by its name does cannot be seen here. */
const AT_ONCE = /addEventListener|subscribe\(|new MarkedText|showModal|\.(?:focus|select)\(|scroll(?:IntoView|To|By)\(|^\S+ useEffect\(\s*\w+\s*[,)]/;

/** The calls of `useEffect` in a file, each up to its closing bracket. */
function lateEffects(text: string): string[] {
  return [...text.matchAll(/\buseEffect\(/g)].map(({ index }) => {
    let end = text.indexOf('(', index) + 1;
    for (let open = 1; open > 0 && end < text.length; end++) open += { '(': 1, ')': -1 }[text[end]!] ?? 0;
    return text.slice(index, end);
  });
}

it('whatever the person can run into is there before the screen is painted, as docs/WEB.md asks for', () => {
  const files = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((file) => /\.tsx?$/.test(file));
  const effects = files.flatMap((file) => lateEffects(readFileSync(join(SOURCE, file), 'utf8')).map((call) => `${file}: ${call}`));
  expect(effects.length).toBeGreaterThan(20);
  expect(effects.filter((effect) => AT_ONCE.test(effect))).toEqual([]);
});
