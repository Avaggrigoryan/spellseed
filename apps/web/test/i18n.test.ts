import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h } from 'preact';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { en } from '../src/i18n/en/index.ts';
import { isolate, partsOf, pickForm, placeholdersOf, type Message } from '../src/i18n/format.ts';
import { languages, matchLanguage } from '../src/i18n/languages.ts';
import { pseudo } from '../src/i18n/pseudo.ts';
import { formatAgo, formatPercent, locale, setLanguage, t, tx, type Key, type Messages } from '../src/i18n/index.ts';

const SRC = join(import.meta.dirname, '../src');
const english = en as Messages;
const formsOf = (message: Message) => (typeof message === 'string' ? { other: message } : message);
const allKeys = (messages: Messages) => Object.entries(messages).flatMap(([place, texts]) => Object.keys(texts).map((key) => `${place}.${key}`));

function translation(tag: string): Messages {
  const folder = join(SRC, 'i18n', tag);
  return Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .map((file) => [file.replace(/\.json$/, ''), JSON.parse(readFileSync(join(folder, file), 'utf8'))]),
  );
}

beforeAll(() => {
  // The one thing setLanguage touches outside itself.
  vi.stubGlobal('document', { documentElement: { lang: '', dir: '' } });
});
afterEach(() => setLanguage('en'));

describe('format', () => {
  it('reads values and nested elements', () => {
    expect(partsOf('Is <b>{word} <i>here</i></b>?')).toEqual([
      { kind: 'text', text: 'Is ' },
      {
        kind: 'element',
        name: 'b',
        parts: [
          { kind: 'value', name: 'word' },
          { kind: 'text', text: ' ' },
          { kind: 'element', name: 'i', parts: [{ kind: 'text', text: 'here' }] },
        ],
      },
      { kind: 'text', text: '?' },
    ]);
  });

  it.each(['<b>open', 'closed</b>', '<a><b></a></b>'])('refuses %s', (message) => {
    expect(() => partsOf(message)).toThrow(/Unexpected|Missing/);
  });

  it('chooses plural forms by the rules of the language', () => {
    const arabic = { zero: '0', one: '1', two: '2', few: 'few', many: 'many', other: 'other' };
    expect([0, 1, 2, 3, 11, 100].map((count) => pickForm(arabic, count, 'ar'))).toEqual(['0', '1', '2', 'few', 'many', 'other']);
    // French counts nought as one; a missing form falls back to "other".
    expect(pickForm({ one: 'un', other: 'autres' }, 0, 'fr')).toBe('un');
    expect(pickForm({ other: 'words' }, 1, 'en')).toBe('words');
  });

  it('fences off only what runs in the other direction', () => {
    expect(isolate('ئەركىن', 'ltr')).toBe('\u2068ئەركىن\u2069');
    expect(isolate('𞤀𞤣𞤤𞤢𞤥', 'ltr')).toBe('\u2068𞤀𞤣𞤤𞤢𞤥\u2069');
    expect(isolate('ẹ̀tọ́', 'ltr')).toBe('ẹ̀tọ́');
    expect(isolate('ẹ̀tọ́', 'rtl')).toBe('\u2068ẹ̀tọ́\u2069');
    expect(isolate('12.5', 'rtl')).toBe('12.5');
  });
});

describe('t and tx', () => {
  it('fills in values and formats numbers', () => {
    expect(t('common.words', { count: 1 })).toBe('1 word');
    expect(t('common.words', { count: 12_345 })).toBe('12,345 words');
    expect(t('front.removed', { title: '{count} <b>' })).toBe('“{count} <b>” was removed.');
  });

  it('puts elements where the message has them', () => {
    const seen: unknown[] = [];
    tx('front.hero', { squiggle: (text) => (seen.push(text), h('u', null, text)) });
    expect(JSON.stringify(seen)).toContain('spelling mistake');
  });

  it('switches language, falls back to English for a missing text, and keeps that readable from right to left', async () => {
    await setLanguage('ar');
    expect(document.documentElement).toEqual({ lang: 'ar', dir: 'rtl' });
    expect(t('common.cancel')).toBe(translation('ar').common!.cancel);
    english.common!.onlyInEnglish = 'New here.';
    expect(t('common.onlyInEnglish' as Key)).toBe('\u2066New here.\u2069');
    await setLanguage('fr');
    expect(t('common.onlyInEnglish' as Key)).toBe('New here.');
    delete english.common!.onlyInEnglish;
  });

  it('stays in English for a language it does not have', async () => {
    await setLanguage('tlh');
    expect(locale.value).toBe('en');
  });

  it('says 100 % only when it is true', () => {
    expect(formatPercent(0.9999, 1)).toBe('99.9%');
    expect(formatPercent(1, 1)).toBe('100%');
  });

  it('names a moment in the past, never in the future', () => {
    const now = Date.UTC(2026, 5, 15, 12);
    const ago = (seconds: number) => formatAgo(now - seconds * 1000, now);
    expect([ago(-50), ago(10), ago(125), ago(7300), ago(90_000), ago(40 * 86_400)]).toEqual([
      'now', 'now', '2 minutes ago', '2 hours ago', 'yesterday', 'May 6, 2026',
    ]);
  });
});

describe('languages', () => {
  it('takes the first language of the browser that we have', () => {
    expect(matchLanguage(['qu-PE', 'es-419', 'en'])).toBe('es');
    expect(matchLanguage(['AR'])).toBe('ar');
    expect(matchLanguage(['arn', 'yo'])).toBe('en');
    expect(matchLanguage([])).toBe('en');
  });

  it.each(languages.slice(1))('$tag: only existing keys, same placeholders, all plural forms', ({ tag }) => {
    const translated = translation(tag);
    const forms = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
    const problems: string[] = [];
    for (const [place, texts] of Object.entries(translated)) {
      for (const [key, message] of Object.entries(texts)) {
        const original = english[place]?.[key];
        if (original === undefined) {
          problems.push(`${place}.${key} does not exist in English`);
          continue;
        }
        const wanted = placeholdersOf(formsOf(original).other);
        for (const [form, text] of Object.entries(formsOf(message))) {
          // "one" may say the number in a word, as in "a text".
          const names = placeholdersOf(text);
          const missing = wanted.filter((name) => !names.includes(name) && !(name === '{count}' && ['zero', 'one', 'two'].includes(form)));
          const extra = names.filter((name) => !wanted.includes(name));
          if (missing.length || extra.length) problems.push(`${place}.${key} (${form}): missing ${missing}, unknown ${extra}`);
        }
        if (typeof original !== 'string' && typeof message !== 'string') {
          const lacking = forms.filter((form) => !(form in message));
          if (lacking.length) problems.push(`${place}.${key}: no form for ${lacking}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('has the same placeholders in every English plural form', () => {
    for (const [place, texts] of Object.entries(english)) {
      for (const [key, message] of Object.entries(texts)) {
        const forms = Object.values(formsOf(message)).map((text) => placeholdersOf(text).filter((name) => name !== '{count}'));
        for (const form of forms) expect(form, `${place}.${key}`).toEqual(forms[0]);
      }
    }
  });

  it('stretches the made-up language but leaves placeholders alone', () => {
    const made = pseudo(english);
    expect(allKeys(made)).toEqual(allKeys(english));
    expect(made.front!.underlined).toMatchObject({ other: expect.stringMatching(/^⟦\{count\} óf \{total\} ŵóŕðš/) });
    expect(placeholdersOf(made.front!.hero as string)).toEqual(['<squiggle>']);
  });
});

describe('keys', () => {
  const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path) && !path.includes('service-worker'))
    .map((path) => ({ path, text: readFileSync(join(SRC, path), 'utf8') }));
  const all = sources.map(({ text }) => text).join('\n');
  // t(`shell.place_${place}`): everything that begins like this counts as used.
  const prefixes = [...all.matchAll(/`([a-z]+\.\w*)\$\{/g)].map((match) => match[1]!);

  it('uses only keys that exist', () => {
    const known = new Set(allKeys(english));
    const places = Object.keys(english).join('|');
    const missing = sources.flatMap(({ path, text }) =>
      [...text.matchAll(new RegExp(`['\`]((?:${places})\\.\\w+)['\`]`, 'g'))]
        .map((match) => match[1]!)
        .filter((key) => !known.has(key))
        .map((key) => `${key} in ${path}`),
    );
    expect(missing).toEqual([]);
    expect(prefixes).toContain('shell.place_');
    for (const prefix of prefixes) expect([...known].some((key) => key.startsWith(prefix)), prefix).toBe(true);
  });

  it('has no English text that nobody uses', () => {
    const unused = allKeys(english).filter((key) => !all.includes(`'${key}'`) && !prefixes.some((prefix) => key.startsWith(prefix)));
    expect(unused).toEqual([]);
  });
});
