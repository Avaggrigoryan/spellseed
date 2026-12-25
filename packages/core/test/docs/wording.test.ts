import { describe, expect, it } from 'vitest';
import { filesEndingIn, read } from './helpers.ts';

type Message = string | Record<string, string>;

/** Every English text of the app, and what remains of it around the values that are filled in. */
const texts = filesEndingIn('.json')
  .filter((path) => path.startsWith('apps/web/src/i18n/en/'))
  .flatMap((path) => Object.values(JSON.parse(read(path)) as Record<string, Message>))
  .flatMap((message) => (typeof message === 'string' ? [message] : Object.values(message)))
  .map((text) => text.replace(/<\/?\w+>/g, ''));

const guide = read('docs/GUIDE.md');

describe('docs/GUIDE.md', () => {
  /** Bold words are names from the app, except where they begin a paragraph or a point of a list. */
  const bold = [...guide.matchAll(/(^|[^*])\*\*([^*]+)\*\*/gm)]
    .filter(({ index, 1: sign }) => !/(?:^|\n\s*\n|\n *(?:-|\d+\.) )$/.test(guide.slice(0, index + sign!.length)))
    .map((match) => match[2]!.replace(/\s+/g, ' '));

  it('calls things by the names they have in the app', () => {
    const inApp = (name: string) => {
      const pattern = new RegExp(`^${name.split('…').map((piece) => piece.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      return texts.some((text) => pattern.test(text) || pattern.test(text.replace(/\{\w+\} ?/g, '')));
    };
    expect(bold.length).toBeGreaterThan(25);
    expect(bold.filter((name) => !inApp(name) && !EMPHASIS.has(name))).toEqual([]);
  });
});

/** Bold in the middle of a line, but only for weight. */
const EMPHASIS = new Set(['bold', 'before', 'That is not safe enough.', 'do not put the text in']);
