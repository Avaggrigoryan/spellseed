/**
 * What runs inside the one-page checker. Bundled by scripts/gen-html-runtime.mjs into runtime.generated.ts.
 *
 * The text box is an ordinary textarea, so typing, undo and screen readers work as everywhere. Behind it
 * lies a copy of the text with the same letters in the same places, invisible except for the red lines.
 */
import { createChecker, type Checker } from '@spellseed/checker';
import { inflateSync, strFromU8 } from 'fflate';
import type { LanguageSettings } from '../../../core/src/types.ts';
// Straight from the file: the whole of core would bring megabytes of things this page does not need.
import { tokenize } from '../../../core/src/text/tokenize.ts';
import type { HtmlCheckerStrings } from './strings.ts';

export interface PageSetup {
  language: LanguageSettings;
  strings: HtmlCheckerStrings;
}

interface Line {
  text: string;
  element: HTMLElement;
  /** Words that are not in the list, in order. null until the line has been checked. */
  unlisted: { start: number; end: number; word: string; mark: HTMLElement }[] | null;
}

/** Longest pause for typing while a long text is being checked, in milliseconds. */
const SLICE = 12;
const SHOWN_WORDS = 100;

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const setup = JSON.parse(byId('setup').textContent!) as PageSetup;
const { language, strings } = setup;

const box = byId<HTMLTextAreaElement>('text');
const copy = byId('copy-of-text');
const status = byId('status');
const announcement = byId('announcement');
const list = byId('unlisted');
const popover = byId('popover');
const wordTitle = byId('popover-word');
const suggestions = byId('suggestions');
const suggestionsTitle = byId('suggestions-title');
const numbers = new Intl.NumberFormat(document.documentElement.lang);

let checker: Checker | undefined;
let lines: Line[] = [];
let nextLine = 0;
let timer = 0;
let speaking = 0;
let unsaved = false;
/** The word being typed. It gets its line when the caret leaves it. */
let held: HTMLElement | null = null;
const answers = new Map<string, boolean>();

function fill(text: string, count: number): string {
  return text.replace('{count}', () => numbers.format(count));
}

function isListed(word: string): boolean {
  let answer = answers.get(word);
  if (answer === undefined) answers.set(word, (answer = checker!.check(word)));
  return answer;
}

function checkLine(line: Line): void {
  line.unlisted = [];
  const parts: (Node | string)[] = [];
  let done = 0;
  for (const { start, end, word } of tokenize(line.text, language)) {
    if (isListed(word)) continue;
    const mark = document.createElement('span');
    mark.className = 'squiggle';
    mark.textContent = line.text.slice(start, end);
    parts.push(line.text.slice(done, start), mark);
    line.unlisted.push({ start, end, word, mark });
    done = end;
  }
  if (done > 0 || line.element.childElementCount > 0) line.element.replaceChildren(...parts, line.text.slice(done));
}

/** Checks for a few milliseconds, then lets the browser react to the person. */
function work(): void {
  timer = 0;
  const end = performance.now() + SLICE;
  for (; nextLine < lines.length; nextLine++) {
    if (performance.now() > end) {
      schedule();
      return;
    }
    if (lines[nextLine]!.unlisted === null) checkLine(lines[nextLine]!);
  }
  holdWordAtCaret();
  showResult();
}

function schedule(): void {
  timer ||= window.setTimeout(work);
}

/** Replaces only the lines that changed, so that typing stays quick in a book of a text. */
function readText(): void {
  const texts = box.value.split('\n');
  let same = 0;
  while (same < texts.length && same < lines.length && lines[same]!.text === texts[same]) same++;
  let tail = 0;
  while (tail < Math.min(texts.length, lines.length) - same && lines.at(-1 - tail)!.text === texts.at(-1 - tail)) tail++;
  const changed = texts.slice(same, texts.length - tail).map((text): Line => {
    const element = document.createElement('div');
    element.textContent = text;
    return { text, element, unlisted: text === '' ? [] : null };
  });
  const after = lines[lines.length - tail]?.element ?? null;
  for (const { element } of lines.slice(same, lines.length - tail)) element.remove();
  const fragment = document.createDocumentFragment();
  fragment.append(...changed.map(({ element }) => element));
  copy.insertBefore(fragment, after);
  lines = [...lines.slice(0, same), ...changed, ...lines.slice(lines.length - tail)];
  nextLine = Math.min(nextLine, same);
  if (checker) {
    status.textContent = strings.checking;
    schedule();
  }
}

function showResult(): void {
  const found = new Map<string, number>();
  for (const line of lines) for (const { word } of line.unlisted!) found.set(word, (found.get(word) ?? 0) + 1);
  const text = box.value.trim() === '' ? strings.hint : found.size === 0 ? strings.allListed : fill(strings.unlisted, found.size);
  status.textContent = text;
  // Spoken only when the person has stopped typing.
  window.clearTimeout(speaking);
  speaking = window.setTimeout(() => (announcement.textContent = text), 1200);

  list.replaceChildren(...[...found.keys()].slice(0, SHOWN_WORDS).map((word) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.lang = language.tag;
    button.dir = language.direction;
    button.textContent = word;
    button.addEventListener('click', () => openFirst(word, button));
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
  if (found.size > SHOWN_WORDS) {
    const item = document.createElement('li');
    item.textContent = fill(strings.more, found.size - SHOWN_WORDS);
    list.append(item);
  }
}

interface Place {
  /** Offset in the whole text. */
  start: number;
  end: number;
  word: string;
  mark: HTMLElement;
}

function* places(): Generator<Place> {
  let offset = 0;
  for (const line of lines) {
    for (const { start, end, word, mark } of line.unlisted ?? []) yield { start: offset + start, end: offset + end, word, mark };
    offset += line.text.length + 1;
  }
}

function placeAt(position: number): Place | undefined {
  for (const place of places()) if (position >= place.start && position <= place.end) return place;
  return undefined;
}

function holdWordAtCaret(): void {
  const place = document.activeElement === box && box.selectionStart === box.selectionEnd ? placeAt(box.selectionStart) : undefined;
  const typing = place !== undefined && place.end === box.selectionStart ? place.mark : null;
  if (typing === held) return;
  held?.classList.remove('held');
  typing?.classList.add('held');
  held = typing;
}

function releaseWord(): void {
  held?.classList.remove('held');
  held = null;
}

function choice(text: string, act: () => void): HTMLLIElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', act);
  const item = document.createElement('li');
  item.append(button);
  return item;
}

/** Where the focus goes when the popover closes. */
let opener: HTMLElement = box;

function open(place: Place, from: HTMLElement): void {
  opener = from;
  wordTitle.textContent = place.word;
  const similar = checker!.suggest(place.word);
  suggestionsTitle.textContent = similar.length > 0 ? strings.similar : strings.noSimilar;
  suggestions.replaceChildren(...similar.map((word) => choice(word, () => {
    close(box);
    replace(place, word);
  })));
  byId('leave').onclick = () => {
    answers.set(place.word, true);
    for (const line of lines) if (line.unlisted?.some(({ word }) => word === place.word)) line.unlisted = null;
    nextLine = 0;
    close(box);
    schedule();
  };
  popover.hidden = false;
  // Beside the word, but never outside the page. All of it in physical pixels, so it works in both directions.
  const page = popover.offsetParent!.getBoundingClientRect();
  const word = place.mark.getClientRects()[0] ?? place.mark.getBoundingClientRect();
  const start = language.direction === 'rtl' ? word.right - popover.offsetWidth : word.left;
  popover.style.left = `${Math.max(0, Math.min(start - page.left, page.width - popover.offsetWidth))}px`;
  popover.style.top = `${word.bottom - page.top + 6}px`;
  popover.scrollIntoView({ block: 'nearest' });
}

function close(focus?: HTMLElement): void {
  popover.hidden = true;
  focus?.focus();
}

function openFirst(word: string, from: HTMLElement): void {
  for (const place of places()) {
    if (place.word !== word) continue;
    place.mark.scrollIntoView({ block: 'center' });
    open(place, from);
    popover.querySelector('button')!.focus();
    return;
  }
}

function replace(place: Place, word: string): void {
  box.setSelectionRange(place.start, place.end);
  // Outdated, but the only way that lets the person undo the change with Ctrl+Z.
  if (!document.execCommand('insertText', false, word)) {
    box.setRangeText(word, place.start, place.end, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

box.addEventListener('input', () => {
  unsaved = box.value !== '';
  close();
  readText();
});
box.addEventListener('blur', releaseWord);
document.addEventListener('selectionchange', () => {
  if (held !== null) holdWordAtCaret();
});
box.addEventListener('click', () => {
  if (box.selectionStart !== box.selectionEnd) return;
  const place = placeAt(box.selectionStart);
  if (place === undefined) close();
  else open(place, box);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !popover.hidden) close(opener.isConnected ? opener : box);
});
document.addEventListener('pointerdown', (event) => {
  if (!popover.hidden && event.target !== box && !popover.contains(event.target as Node)) close();
});
byId('close').addEventListener('click', () => close(opener.isConnected ? opener : box));

const copyButton = byId('copy');
copyButton.addEventListener('click', () => {
  const selection = [box.selectionStart, box.selectionEnd] as const;
  box.focus();
  box.select();
  // navigator.clipboard is missing in pages opened from a disk in some browsers; this works everywhere.
  if (document.execCommand('copy')) {
    unsaved = false;
    copyButton.textContent = strings.copied;
    announcement.textContent = strings.copied;
    window.setTimeout(() => (copyButton.textContent = strings.copy), 2000);
  }
  box.setSelectionRange(...selection);
  copyButton.focus();
});
byId('print').addEventListener('click', () => window.print());
window.addEventListener('beforeunload', (event) => {
  if (!unsaved) return;
  event.preventDefault();
  // Chrome and Edge do without this only since version 119.
  event.returnValue = true;
});

// The browser may have kept the text of the last visit. It is shown at once and checked when the words are ready.
readText();
status.textContent = strings.checking;
window.setTimeout(() => {
  const packed = Uint8Array.from(atob(byId('words').textContent!), (char) => char.charCodeAt(0));
  const [aff, dic] = strFromU8(inflateSync(packed)).split('\0') as [string, string];
  checker = createChecker(aff, dic);
  nextLine = 0;
  work();
});
