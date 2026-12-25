import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, derivePattern, newSource, packProject, type Decision, type Project } from '@spellseed/core';
import { openProject } from './support.ts';

/** Two copies of a Yoruba project whose people do not agree on everything. */

const TEXT = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba. Wọ́n ní ẹ̀bùn ti làákàyè àti ti ẹ̀rí-ọkàn. Ó sì yẹ kí wọn ó máa hùwà sí ara wọn gẹ́gẹ́ bí ọmọ ìyá.';
const SECOND = ['Ọmọ náà lọ sí ilé.', 'Ọmọ náà ti lọ sí ilé ìwé.'] as const;

function copy({ title, decisions, member, second }: { title: string; decisions: Decision[]; member: 'yes' | 'no'; second: string }): Project {
  const language = defaultLanguage('yo');
  const project = createProject(language, { title });
  return {
    ...project,
    sources: [newSource({ title: 'Àpilẹ̀kọ kìíní', text: TEXT }, language), { ...newSource({ title: 'Ìtàn', text: second }, language), id: 'itan' }],
    decisions: new Map(decisions.map((decision) => [decision.word, decision])),
    patterns: [{ ...derivePattern('ọmọ', ['ọmọkùnrin', 'ọmọbìnrin']), id: 'omo', members: [{ word: 'ìyá', verdict: member, except: [] }] }],
  };
}

export const mine = (): Project => copy({
  title: 'Ìwé', member: 'yes', second: SECOND[0],
  decisions: [
    { word: 'ẹ̀tọ́', verdict: 'yes', by: 'Adé', at: '2026-01-02' },
    { word: 'làákàyè', verdict: 'yes' },
    { word: 'wọn', verdict: 'no', fix: 'wọ́n' },
    { word: 'ọmọ', verdict: 'yes' },
  ],
});

export const hers = (): Project => copy({
  title: 'Ìwé atúmọ̀ èdè', member: 'no', second: SECOND[1],
  decisions: [
    { word: 'ẹ̀tọ́', verdict: 'no', fix: 'ẹtọ́', by: 'Bísí', at: '2026-01-05', note: 'Without the first accent, as in the school book.' },
    { word: 'làákàyè', verdict: 'no' },
    { word: 'wọn', verdict: 'no', fix: 'won' },
    { word: 'ọmọ', verdict: 'yes' },
  ],
});

/** Merges a copy through the menu, as people do. */
export async function mergeCopy(page: Page, project: Project, name = 'bisi.spellseed'): Promise<void> {
  await page.getByRole('button', { name: 'Menu' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Merge a colleague’s copy' }).click()]);
  await chooser.setFiles({ name, mimeType: 'application/zip', buffer: Buffer.from(packProject(project)) });
}

/** Opens one copy, merges the other and waits for the place where the differences are settled. */
export async function openDisagreeing(page: Page): Promise<void> {
  await openProject(page, mine());
  await mergeCopy(page, hers());
  await page.getByRole('heading', { level: 1, name: 'Settle differences' }).waitFor();
}
