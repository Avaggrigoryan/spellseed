import type { Project } from '@spellseed/core';
import { t } from '../i18n/index.ts';
import { go } from '../router.ts';
import { toast } from '../ui/index.ts';
import { errorText } from './errors.ts';
import { store, worker } from './index.ts';

/** Hands a finished file to the browser's downloads. */
export function download(name: string, bytes: Uint8Array | string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Safari starts reading a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A name that every system accepts, in the letters of the language itself. */
export function fileName(title: string, ending: string): string {
  const plain = title
    .normalize('NFC')
    .replace(/[\p{C}\p{Z}<>:"/\\|?*.]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return `${[...plain].slice(0, 60).join('') || 'spellseed'}${ending}`;
}

/** Saves a project as a .spellseed file and says what is not in it. Without an argument: the open one. */
export async function saveAsFile(other?: Project): Promise<void> {
  const project = other ?? store.project.value;
  if (!project) return;
  const file = fileName(project.info.title || project.language.name, '.spellseed');
  try {
    download(file, await worker.call('pack', other && { project: other }), 'application/zip');
  } catch (error) {
    toast(t('common.unexpected', { reason: errorText(error) }));
    return;
  }
  const missing = project.sources.filter((source) => !source.shareText && source.text !== undefined).length;
  toast(missing > 0 ? t('shell.privateTexts', { count: missing, file }) : t('shell.savedFile', { file }));
}

/** What the window for choosing a project offers. Dictionaries too: whoever takes one for a project is told where it goes. */
export const PROJECT_FILES = '.spellseed,.oxt,.xpi,.aff,.dic';

const isDictionary = ({ name }: File) => /\.(oxt|xpi|aff|dic)$/i.test(name);

/** Goes to "Repair a dictionary" with this file. */
export async function openInRepair(file: File): Promise<void> {
  try {
    const { isUnsaved, openFiles } = await import('../screens/repair/state.ts');
    go({ name: 'repair' });
    // The work on another one is not thrown away for this.
    if (isUnsaved.value) toast(t('repair.notReplaced', { file: file.name }));
    else await openFiles([file]);
  } catch (error) {
    toast(t('common.unexpected', { reason: errorText(error) }));
  }
}

/** Says where a dictionary can be opened, until somebody goes there or closes the message. */
function leadToRepair(file: File): void {
  toast(t('repair.notAProject', { file: file.name }), { label: t('repair.openThere'), run: () => void openInRepair(file) });
}

/** Adds a .spellseed file to the projects on this device and goes to it. */
export async function openProjectFile(file: File): Promise<void> {
  if (isDictionary(file)) return leadToRepair(file);
  try {
    const project = await worker.call('unpack', { bytes: new Uint8Array(await file.arrayBuffer()) });
    const id = await store.add(project);
    go({ name: 'project', id, place: 'texts' });
  } catch (error) {
    toast(t('common.openFailed', { file: file.name, reason: errorText(error) }));
  }
}

/** Brings the work of a colleague's copy into the open project, as one step that can be undone. */
export async function mergeProjectFile(file: File, into = store.summary.value?.id): Promise<void> {
  if (isDictionary(file)) return leadToRepair(file);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const before = store.project.value;
    if (store.summary.value?.id !== into) return;
    const merged = await worker.call('merge', { bytes, name: file.name });
    if ('otherLanguage' in merged) {
      toast(t('shell.mergeOther', { file: file.name, language: merged.otherLanguage }));
    } else if (store.project.value !== before) {
      // The answer was worked out for a project that has moved on. Rare, and quick to do again.
      await mergeProjectFile(file, into);
    } else {
      store.edit(merged.change, { key: 'shell.mergeStep', values: { file: file.name, count: merged.conflicts } });
      // That place says how the merge went. A message on top of it would hide the first question.
      if (merged.conflicts > 0) go({ name: 'project', id: store.summary.value!.id, place: 'differences' });
      else toast(t('shell.merged', { file: file.name }));
    }
  } catch (error) {
    toast(t('common.openFailed', { file: file.name, reason: errorText(error) }));
  }
}

/** Opens the example in the invented language: the one from last time if it is still there. */
export async function openExample(): Promise<void> {
  try {
    await store.refreshList();
    const existing = store.list.value?.find((project) => project.example);
    const id = existing?.id ?? (await store.add(await worker.call('example'), { example: true }));
    go({ name: 'project', id, place: 'words' });
  } catch (error) {
    toast(t('common.unexpected', { reason: errorText(error) }));
  }
}

/** Lets the user pick one file, as if a file field had been clicked. */
export function chooseFile(accept: string, onFile: (file: File) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) onFile(file);
  };
  input.click();
}
