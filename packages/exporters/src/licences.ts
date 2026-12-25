import { oneLine } from './text.ts';

/** Licences people are likely to choose for a word list. Anything else is quoted as it was written. */
const KNOWN: Record<string, { name: string; url: string }> = {
  'CC0-1.0': { name: 'Creative Commons Zero 1.0 (no rights reserved)', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  'CC-BY-4.0': { name: 'Creative Commons Attribution 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  'CC-BY-SA-4.0': { name: 'Creative Commons Attribution-ShareAlike 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  'CC-BY-NC-4.0': { name: 'Creative Commons Attribution-NonCommercial 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  'CC-BY-NC-SA-4.0': { name: 'Creative Commons Attribution-NonCommercial-ShareAlike 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  MIT: { name: 'MIT License', url: 'https://opensource.org/license/mit' },
  'Apache-2.0': { name: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' },
  'MPL-2.0': { name: 'Mozilla Public License 2.0', url: 'https://www.mozilla.org/MPL/2.0/' },
  'GPL-2.0-or-later': { name: 'GNU General Public License, version 2 or later', url: 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html' },
  'GPL-3.0-or-later': { name: 'GNU General Public License, version 3 or later', url: 'https://www.gnu.org/licenses/gpl-3.0.html' },
  'LGPL-3.0-or-later': { name: 'GNU Lesser General Public License, version 3 or later', url: 'https://www.gnu.org/licenses/lgpl-3.0.html' },
};

export interface Licence {
  /** For readers: the full name, or what the authors wrote. "" when they chose nothing. */
  name: string;
  url: string | null;
}

export function licenceOf(text: string): Licence {
  const id = oneLine(text);
  return Object.hasOwn(KNOWN, id) ? KNOWN[id]! : { name: id, url: null };
}

/** The MIT licence is only valid when its text travels along; the others are satisfied by a link. */
export function licenceText(licence: string, owners: string, year: string): string | null {
  if (licence.trim() !== 'MIT') return null;
  return `Copyright (c) ${year} ${owners}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
}
