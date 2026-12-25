/** The licences of what is inside of Bun: its own list, which mostly has links, and a file of ours with the texts. */

/** No licence has such a line of its own. */
const LINE = '~'.repeat(78);

/** Every part that the list names, with its link. Parts that only its tests use are not in the program. */
export function linkedNames(list: string): { name: string; link: string }[] {
  const rows = list.split('\n').filter((row) => row.startsWith('| ') && !row.startsWith('| Library') && !row.startsWith('| Package'));
  const found = new Map([['esbuild', 'https://github.com/evanw/esbuild']]);
  for (const row of rows) {
    // The licence in the last column may be a link, too.
    const cell = row.slice(2).replace(/ \| [^|]*\|$/, '');
    for (const [, name, link] of cell.matchAll(/\[([^\]]+)\]\((https:[^)\s]+)\)/g)) {
      const plain = name!.replaceAll('`', '');
      found.set(link!.includes('//crates.io/') ? `${plain} (crate)` : plain, link!);
    }
  }
  return [...found].map(([name, link]) => ({ name, link }));
}

/** Many parts have the same text word for word. It stands there once, under all their names. */
export function writeTexts(texts: readonly { name: string; text: string }[]): string {
  const names = new Map<string, string[]>();
  for (const { name, text } of texts) {
    if (text.includes(LINE)) throw new Error(`The licence of ${name} has a line like those between the texts.`);
    const plain = text.replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trim();
    names.set(plain, [...(names.get(plain) ?? []), name]);
  }
  return [...names].map(([text, all]) => `${LINE}\n${all.join('\n')}\n${LINE}\n\n${text}\n`).join('\n');
}

/** The parts that a file from `writeTexts` has texts for. */
export function namesWithText(texts: string): Set<string> {
  const names = new Set<string>();
  const parts = texts.split(`${LINE}\n`);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    if (parts[i + 1]!.trim() !== '') parts[i]!.trim().split('\n').forEach((name) => names.add(name));
  }
  return names;
}

/** What goes into the programs. Stops the build when a part of Bun comes without its licence. */
export function allBunLicences(list: string, texts: string): string {
  const have = namesWithText(texts);
  const missing = ['Bun', 'JavaScriptCore and WebKit', ...linkedNames(list).map(({ name }) => name)].filter((name) => !have.has(name));
  if (missing.length > 0) throw new Error(`These parts of Bun have no licence text: ${missing.join(', ')}. Run: node scripts/gather-bun-licences.mjs`);
  return `${list.trim()}\n\n## Texts of these licences\n\n${texts}`;
}
