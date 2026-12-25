import { defaultLanguage, type LanguageSettings } from '@spellseed/core';
import { useEffect, useState } from 'preact/hooks';
import { matchLanguage } from '../../i18n/languages.ts';

export interface LanguageEntry {
  tag: string;
  /** In the language of the interface when the browser knows it, otherwise in English. */
  name: string;
  englishName: string;
  /** What its speakers call it, "" when unknown. */
  own: string;
}

type Row = [tag: string, englishName: string, own?: string];

/** Lower case, without accents, apostrophes and other signs: "Guaraní" and "guarani" are the same to a searcher. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\p{M}\p{P}\p{Sk}\p{Lm}]/gu, '')
    .toLowerCase()
    .trim();
}

export function localizedList(rows: Row[], locale: string): LanguageEntry[] {
  let display: Intl.DisplayNames | undefined;
  try {
    if (matchLanguage([locale]) !== 'en') display = new Intl.DisplayNames([locale], { type: 'language', fallback: 'none' });
  } catch {
    // An old browser without these names: English it is.
  }
  return rows.map(([tag, englishName, own = '']) => ({ tag, englishName, own, name: display?.of(tag) ?? englishName }));
}

/** The best matches first: the code itself, then names that begin with the text, then names that contain it. */
export function searchLanguages(entries: LanguageEntry[], query: string, limit = 40): LanguageEntry[] {
  const wanted = fold(query);
  if (!wanted) return [];
  const rank = (entry: LanguageEntry): number => {
    const names = [entry.name, entry.englishName, entry.own].map(fold);
    if (names.includes(wanted)) return 0;
    if (entry.tag === query.trim().toLowerCase()) return 1;
    if (names.some((name) => name.startsWith(wanted))) return 2;
    if (names.some((name) => name.includes(` ${wanted}`))) return 3;
    return names.some((name) => name.includes(wanted)) ? 4 : 5;
  };
  return entries
    .map((entry) => ({ entry, rank: rank(entry) }))
    .filter(({ rank }) => rank < 5)
    .sort((a, b) => a.rank - b.rank || a.entry.name.length - b.entry.name.length || a.entry.name.localeCompare(b.entry.name))
    .slice(0, limit)
    .map(({ entry }) => entry);
}

/** The language alone: "az" for "az-Arab". Not through Intl, which turns Cusco Quechua, "quz", into "qu". */
export const languageOf = (tag: string): string => tag.split('-')[0]!;

/** "AZ_arab" → "az-Arab"; null when it cannot be a language code. */
export function readTag(text: string): string | null {
  const tag = text.trim().replaceAll('_', '-').toLowerCase();
  if (!/^[a-z]{2,3}(-|$)/.test(tag)) return null;
  try {
    new Intl.Locale(tag);
  } catch {
    return null;
  }
  const [language, ...rest] = tag.split('-');
  const script = rest[0]?.length === 4 && /^[a-z]+$/.test(rest[0]) ? rest.shift()! : '';
  const region = rest[0] && /^([a-z]{2}|\d{3})$/.test(rest[0]) ? rest.shift()! : '';
  return [language, script && script[0]!.toUpperCase() + script.slice(1), region.toUpperCase(), ...rest].filter(Boolean).join('-');
}

/** Puts a script into a code, after the language and before everything else. */
export function withScript(tag: string, script: string): string {
  const rest = tag.slice(languageOf(tag).length).replace(/^-[A-Za-z]{4}(?=-|$)/, '');
  return `${languageOf(tag)}-${script}${rest}`;
}

/** A code for a language that has none: "mis" means exactly that, and what follows keeps two of them apart. */
export function tagForName(name: string): string {
  const letters = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);
  return letters ? `mis-x-${letters}` : 'mis';
}

/** What core suggests for a language. Browsers have no names for codes with a private part, so ask without it. */
export function settingsFor(tag: string): LanguageSettings {
  return { ...defaultLanguage(tag.replace(/-x-.*$/, '')), tag };
}

export function scriptOf(tag: string): string {
  return new Intl.Locale(tag).maximize().script ?? 'Latn';
}

/** The list is only fetched when somebody is about to search it. null until it is there, empty when it cannot be had. */
export function useLanguages(locale: string): LanguageEntry[] | null {
  const [entries, setEntries] = useState<LanguageEntry[] | null>(null);
  useEffect(() => {
    let wanted = true;
    import('../../data/languages.json').then(
      ({ default: data }) => wanted && setEntries(localizedList(data.names as Row[], locale)),
      () => wanted && setEntries((before) => before ?? []),
    );
    return () => {
      wanted = false;
    };
  }, [locale]);
  return entries;
}

/** Scripts to choose from, besides the usual one. A code typed in full, "xyz-Rohg", allows any other. */
export const SCRIPTS = [
  'Latn', 'Cyrl', 'Arab', 'Adlm', 'Armn', 'Beng', 'Cans', 'Cher', 'Deva', 'Ethi', 'Geor', 'Grek', 'Gujr', 'Guru', 'Hebr', 'Knda',
  'Mlym', 'Mong', 'Nkoo', 'Orya', 'Sinh', 'Syrc', 'Taml', 'Telu', 'Tfng', 'Thaa', 'Vaii',
];

export function scriptName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale, 'en'], { type: 'script' }).of(code) ?? code;
  } catch {
    return code;
  }
}
