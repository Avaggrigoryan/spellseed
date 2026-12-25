import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const REPOSITORY = join(import.meta.dirname, '../../../..');
export const read = (path: string) => readFileSync(join(REPOSITORY, path), 'utf8');

/** What is made or downloaded, and what others wrote. */
const SKIPPED = new Set(['node_modules', 'dist', 'release', 'coverage', '.git', '.cache', 'bun-licences', 'test-results', 'playwright-report']);

/** All files with this ending, as paths from the top of the repository. */
export function filesEndingIn(ending: string, folder = ''): string[] {
  return readdirSync(join(REPOSITORY, folder), { withFileTypes: true })
    .flatMap((entry) => {
      const path = folder === '' ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : filesEndingIn(ending, path);
      return entry.name.endsWith(ending) ? [path] : [];
    })
    .sort();
}

/** Without what stands between ``` or is set in by four spaces after an empty line. */
const withoutBlocks = (markdown: string) =>
  markdown.replace(/^ *(`{3,})[^\n]*\n[\s\S]*?^ *\1 *$/gm, '').replace(/(?<=\n\s*\n)(?: {4,}.*(?:\n|$))+/g, '');

/** Without code, in which brackets are no links and # begins no heading. */
export function withoutCode(markdown: string): string {
  return withoutBlocks(markdown).replace(/(`+)[^`][\s\S]*?\1/g, (code) => code.replace(/[[\]()#]/g, ' '));
}

/** Where the links and pictures of a page lead. */
export function linksOf(markdown: string): string[] {
  const text = withoutCode(markdown);
  return [
    ...[...text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)].map((match) => match[1]!),
    ...[...text.matchAll(/^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm)].map((match) => match[1]!),
    ...[...text.matchAll(/<(?:a|img|source)\b[^>]*?\b(?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1]!),
  ];
}

/** The part after # that GitHub gives to each heading. */
export function anchorsOf(markdown: string): string[] {
  const seen = new Map<string, number>();
  const headings = withoutBlocks(markdown).matchAll(/^#{1,6} +(.+?) *#*$/gm);
  return [...headings].map((match) => {
    const plain = match[1]!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
    const count = seen.get(plain) ?? 0;
    seen.set(plain, count + 1);
    return count === 0 ? plain : `${plain}-${count}`;
  });
}

export const exists = (path: string) => existsSync(join(REPOSITORY, path));
