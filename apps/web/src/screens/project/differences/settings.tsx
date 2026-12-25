import type { Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { formatNumber, t, tx, type Key } from '../../../i18n/index.ts';
import { UserText } from '../../../ui/index.ts';

/** What a setting is called on the screens where people change it. */
const NAMES: Record<string, Key> = {
  'info.title': 'differences.setting_title',
  'info.description': 'differences.setting_description',
  'info.authors': 'differences.setting_authors',
  'info.licence': 'differences.setting_licence',
  'info.homepage': 'differences.setting_homepage',
  'info.addonId': 'differences.setting_addonId',
  'language.name': 'differences.setting_languageName',
  'language.englishName': 'differences.setting_englishName',
  'language.direction': 'differences.setting_direction',
  'language.wordChars': 'differences.setting_wordChars',
  'language.edgeChars': 'differences.setting_edgeChars',
  'language.ignoreChars': 'differences.setting_ignoreChars',
  'language.apostrophe': 'differences.setting_apostrophe',
  'language.casing': 'differences.setting_casing',
  'language.splitAtHyphen': 'differences.setting_hyphen',
  'clean.dedupeLines': 'differences.setting_dedupeLines',
  'clean.fixMixedScripts': 'differences.setting_fixMixedScripts',
  'review.autoAccept': 'differences.setting_autoAccept',
  'review.autoMinCount': 'differences.setting_autoMinCount',
  'review.autoMaxSuspicion': 'differences.setting_autoMaxSuspicion',
  'review.includeOpen': 'differences.setting_includeOpen',
};
const OF_PATTERN: Record<string, Key> = {
  name: 'differences.setting_patternName',
  'example.base': 'differences.setting_patternBase',
};
const OF_TEXT: Record<string, Key> = {
  title: 'differences.setting_textTitle',
  author: 'differences.setting_textAuthor',
  licence: 'differences.setting_textLicence',
  permission: 'differences.setting_textPermission',
};

/** "patterns/plural.name" is about the endings of a word, which people know by that word. */
export function SettingName({ project, path }: { project: Project; path: string }) {
  const own = NAMES[path];
  if (own) return <>{t(own)}</>;
  for (const { id, example } of project.patterns) {
    const key = path.startsWith(`patterns/${id}.`) && OF_PATTERN[path.slice(`patterns/${id}.`.length)];
    if (key) return <>{tx('differences.ofPattern', { setting: t(key), name: <UserText language={project.language} size="plain">{example.base}</UserText> })}</>;
  }
  for (const { id } of project.sources) {
    const key = path.startsWith(`sources/${id}.`) && OF_TEXT[path.slice(`sources/${id}.`.length)];
    if (key) return <>{t(key)}</>;
  }
  // From a newer version of the program: its own name for it is all there is.
  return <>{tx('differences.ofPattern', { setting: t('differences.setting_other'), name: <code translate={false}>{path}</code> })}</>;
}

/** The value in words where it is a choice, and as it is where somebody typed it. */
export function settingValue(path: string, value: unknown): { text: string; isTheirs: boolean } {
  const ours = (text: string) => ({ text, isTheirs: false });
  if (path === 'language.apostrophe' && value === null) return ours(t('differences.asTyped'));
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) return ours(t('differences.nothing'));
  if (path === 'language.direction') return ours(t(value === 'rtl' ? 'differences.rtl' : 'differences.ltr'));
  if (path === 'language.casing') return ours(t(`letters.casing_${value as 'default' | 'turkic' | 'none'}`));
  if (typeof value === 'boolean') return ours(t(value ? 'differences.on' : 'differences.off'));
  if (typeof value === 'number') return ours(formatNumber(value));
  if (typeof value === 'string') return { text: value, isTheirs: true };
  if (Array.isArray(value) && value.every((entry) => typeof entry === 'string')) return { text: value.join('\n'), isTheirs: true };
  return { text: JSON.stringify(value), isTheirs: true };
}

export function SettingValue({ path, value }: { path: string; value: unknown }): ComponentChildren {
  const { text, isTheirs } = settingValue(path, value);
  return isTheirs ? <p class="side-value" dir="auto" translate={false}>{text}</p> : <p class="side-value">{text}</p>;
}
