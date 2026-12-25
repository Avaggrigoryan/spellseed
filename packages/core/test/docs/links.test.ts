import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anchorsOf, exists, filesEndingIn, linksOf, read } from './helpers.ts';

/** Pages of the repository itself, reached with ../../ from any page on GitHub, so that nobody has to know its address. */
const PAGES = /^owner\/name\/(?:releases|issues|security\/advisories\/new)$/;

/** What is wrong with this link, or null. */
function fault(page: string, link: string, pages = read): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return null;
  if (link.startsWith('/')) return 'begins with a slash';
  const [path = '', anchor] = link.split('#');
  const target = path === '' ? page : posix.join(posix.dirname(page), decodeURI(path));
  if (target.startsWith('..')) {
    return PAGES.test(posix.join('owner/name/blob/main', posix.dirname(page), path)) ? null : 'leads out of the repository';
  }
  if (!exists(target)) return 'leads to nothing';
  if (anchor !== undefined && target.endsWith('.md') && !anchorsOf(pages(target)).includes(decodeURIComponent(anchor))) {
    return 'names a heading that is not there';
  }
  return null;
}

describe('links in the documentation', () => {
  const pages = filesEndingIn('.md');

  it('looks at the pages people read', () => {
    expect(pages).toEqual(expect.arrayContaining(['README.md', 'docs/GUIDE.md', '.github/PULL_REQUEST_TEMPLATE.md', 'bench/RESULTS.md']));
    expect(linksOf(read('README.md')).length).toBeGreaterThan(30);
  });

  it.each(pages)('%s', (page) => {
    const faults = linksOf(read(page)).flatMap((link) => {
      const found = fault(page, link);
      return found === null ? [] : [`${link} ${found}`];
    });
    expect(faults).toEqual([]);
  });

  it('would notice', () => {
    expect(fault('docs/GUIDE.md', 'nothing.md')).toBe('leads to nothing');
    expect(fault('docs/GUIDE.md', 'CLI.md#nothing')).toBe('names a heading that is not there');
    expect(fault('docs/GUIDE.md', '../../issues')).toBe('leads out of the repository');
    expect(fault('docs/GUIDE.md', '../../../issues')).toBeNull();
    expect(fault('README.md', '../../releases')).toBeNull();
    expect(linksOf('[a](b.md) ![c](d.png "e") `[f](g.md)`\n```\n[h](i.md)\n```\n[j]: k.md')).toEqual(['b.md', 'd.png', 'k.md']);
    expect(anchorsOf('# A, b?\n## `c` d\n```\n# no\n```\n# A b')).toEqual(['a-b', 'c-d', 'a-b-1']);
  });

  it('shows every picture in docs/images somewhere', () => {
    const shown = pages.flatMap((page) => linksOf(read(page)).map((link) => posix.join(posix.dirname(page), link)));
    const pictures = [...filesEndingIn('.webp'), ...filesEndingIn('.png')].filter((path) => path.startsWith('docs/images/'));
    expect(pictures.length).toBeGreaterThan(0);
    expect(pictures.filter((path) => !shown.includes(path))).toEqual([]);
  });
});
