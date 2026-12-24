/** The languages of the interface. To add one, see docs/WEB.md. */
export interface InterfaceLanguage {
  tag: string;
  /** Its own name for itself. */
  name: string;
  direction: 'ltr' | 'rtl';
  /** Not yet read by a native speaker. The language menu says so. */
  draft?: true;
}

export const languages: InterfaceLanguage[] = [
  { tag: 'en', name: 'English', direction: 'ltr' },
  { tag: 'es', name: 'Español', direction: 'ltr', draft: true },
  { tag: 'fr', name: 'Français', direction: 'ltr', draft: true },
  { tag: 'ar', name: 'العربية', direction: 'rtl', draft: true },
];

/** The first of the wanted languages that we have, comparing the language part only. */
export function matchLanguage(wanted: readonly string[]): string {
  for (const tag of wanted) {
    const base = tag.toLowerCase().split('-')[0];
    const found = languages.find((language) => language.tag === base);
    if (found) return found.tag;
  }
  return 'en';
}
