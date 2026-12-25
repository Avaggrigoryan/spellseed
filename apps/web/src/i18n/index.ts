import { batch, computed, signal } from '@preact/signals';
import { createElement, Fragment, type ComponentChild, type ComponentChildren } from 'preact';
import { en } from './en/index.ts';
import { isolate, partsOf, pickForm, type Message, type Part } from './format.ts';
import { languages, matchLanguage, type InterfaceLanguage } from './languages.ts';

export { languages, translated } from './languages.ts';

/** Texts of one interface language: file name → key → message. */
export type Messages = Record<string, Record<string, Message>>;

type English = typeof en;
/** "file.key", checked by the compiler. */
export type Key = { [File in keyof English & string]: `${File}.${keyof English[File] & string}` }[keyof English & string];

export type Value = string | number;
/** Values for `{name}`, and functions that wrap `<name>…</name>`. */
export type RichValues = Record<string, ComponentChild | ((children: ComponentChildren) => ComponentChild)>;

/** Longer, accented English for finding untranslated text. Only the component kit offers it. */
export const PSEUDO = 'en-XA';

const ENGLISH = languages[0]!;
const STORAGE_KEY = 'spellseed.language';

const language = signal<InterfaceLanguage>(ENGLISH);
const translations = signal<Messages>({});

export const locale = computed(() => language.value.tag);
export const direction = computed(() => language.value.direction);

// Every file of a translation is its own small chunk, fetched when somebody picks that language.
const files = import.meta.glob<{ default: Record<string, Message> }>(['./*/*.json', '!./en/*.json']);

async function load(tag: string): Promise<Messages> {
  if (tag === ENGLISH.tag) return {};
  if (tag === PSEUDO) return (await import('./pseudo.ts')).pseudo(en);
  const wanted = Object.entries(files).filter(([path]) => path.startsWith(`./${tag}/`));
  const loaded = await Promise.all(
    wanted.map(async ([path, read]) => [/([\w-]+)\.json$/.exec(path)![1]!, (await read()).default] as const),
  );
  return Object.fromEntries(loaded);
}

/** Switches the interface. Rejects, changing nothing, when the texts cannot be loaded. */
export async function setLanguage(tag: string): Promise<void> {
  const next =
    tag === PSEUDO ? { ...ENGLISH, tag, name: 'Pseudo' } : (languages.find((entry) => entry.tag === tag) ?? ENGLISH);
  const messages = await load(next.tag);
  batch(() => {
    translations.value = messages;
    language.value = next;
  });
  document.documentElement.lang = next.tag;
  document.documentElement.dir = next.direction;
}

/** setLanguage for a choice the user made: it also holds next time. */
export async function chooseLanguage(tag: string): Promise<void> {
  await setLanguage(tag);
  try {
    localStorage.setItem(STORAGE_KEY, tag);
  } catch {
    // Storage is switched off: the choice lasts until the page is closed.
  }
}

/** The language chosen last time, otherwise the first one the browser asks for that we have. */
export function preferredLanguage(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;
  } catch {
    // As above.
  }
  return matchLanguage(navigator.languages);
}

function find(key: string): { message: Message; locale: string } {
  const dot = key.indexOf('.');
  const place = key.slice(0, dot);
  const name = key.slice(dot + 1);
  const translated = translations.value[place]?.[name];
  if (translated !== undefined) return { message: translated, locale: locale.value };
  const original = (en as Messages)[place]?.[name];
  if (original === undefined && import.meta.env.DEV) console.error(`No text for "${key}"`);
  return { message: original ?? key, locale: ENGLISH.tag };
}

/** English in the middle of a right-to-left page: without this its full stop jumps to the wrong end. */
const isForeign = (locale: string) => locale === ENGLISH.tag && direction.value === 'rtl';

function show(value: Value): string {
  return typeof value === 'number' ? formatNumber(value) : isolate(value, direction.value);
}

/** The text for a key, as a string. */
export function t(key: Key, values: Record<string, Value> = {}): string {
  const { message, locale } = find(key);
  const flat = (parts: Part[]): string =>
    parts
      .map((part) => {
        if (part.kind === 'text') return part.text;
        if (part.kind === 'element') return flat(part.parts);
        const value = values[part.name];
        return value === undefined ? `{${part.name}}` : show(value);
      })
      .join('');
  const text = flat(partsOf(pickForm(message, values.count, locale)));
  return isForeign(locale) ? `\u2066${text}\u2069` : text;
}

/** The text for a key with elements in it: `tx('front.commandLineBody', { code: (text) => <code>{text}</code> })`. */
export function tx(key: Key, values: RichValues = {}): ComponentChildren {
  const { message, locale } = find(key);
  const build = (parts: Part[]): ComponentChild[] =>
    parts.map((part) => {
      if (part.kind === 'text') return part.text;
      const value = values[part.name];
      if (part.kind === 'element') {
        const children = createElement(Fragment, null, ...build(part.parts));
        return typeof value === 'function' ? value(children) : children;
      }
      if (typeof value === 'number') return formatNumber(value);
      if (typeof value === 'string') return createElement('bdi', null, value);
      return value === undefined || typeof value === 'function' ? `{${part.name}}` : value;
    });
  const parts = build(partsOf(pickForm(message, values.count, locale)));
  return isForeign(locale) ? createElement('bdi', { lang: locale, dir: 'ltr' }, ...parts) : createElement(Fragment, null, ...parts);
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale.value, options).format(value);
}

/** Rounds down: 100 % is only ever said when it is true. */
export function formatPercent(share: number, digits = 0): string {
  return formatNumber(share, { style: 'percent', maximumFractionDigits: digits, roundingMode: 'floor' });
}

/** "3 hours ago". */
export function formatAgo(time: number, now: number): string {
  const seconds = Math.min(0, Math.round((time - now) / 1000));
  const relative = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' });
  if (seconds > -60) return relative.format(0, 'second');
  if (seconds > -3600) return relative.format(Math.ceil(seconds / 60), 'minute');
  if (seconds > -86_400) return relative.format(Math.ceil(seconds / 3600), 'hour');
  if (seconds > -30 * 86_400) return relative.format(Math.ceil(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(time);
}
