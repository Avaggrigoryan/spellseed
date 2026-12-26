import type { Locator, Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource, type Project, type Source } from '@spellseed/core';
import { openDisagreeing } from './disagreeing.ts';
import { EXAMPLE, expect, goToPlace, makeProject, openExample, openProject, test } from './support.ts';
import { chooseDictionary, loose, YORUBA } from './troubled-dictionaries.ts';
import { openTroubledLetters } from './troubled-texts.ts';

/*
 * On a slow computer the answers of the worker come late. What they bring must not push away a button that somebody is about
 * to press. Here one answer after the other is let in, and after each everything has to stand where it stood before. That is
 * as strict on a fast computer as on a slow one.
 */

/** What may move, because nobody has to hit it at that moment. */
const MAY_MOVE = [
  // The page at the side goes to the word that is asked about.
  '.page-sheet-body',
  // Below everything else.
  '.workspace-foot',
  // Notes come in below the text they are about.
  '.text-row ~ .text-row',
  // Below the words that are not in the list. They come and go while somebody writes.
  '.try:has(.try-side-title) ~ *',
  // Comes up empty only when it takes long.
  'dialog:has(> .dialog-body > .progress:only-child)',
].join();

// Late enough by themselves.
test.use({ delay: 0 });

/** In the page. */
declare const answers: {
  /** Waits for the answers that are on their way. Then nothing gets through to the worker, also when the page is loaded again. */
  hold(): Promise<void>;
  /** Lets one question through and waits for the answer. */
  letOneIn(): Promise<unknown>;
  /** Lets one question after the other through, until this is there and nothing is asked any more. Tells what moved with each answer. */
  letIn(until: string): Promise<string[]>;
};

const watch = (page: Page) =>
  page.addInitScript((mayMove) => {
    const post = Worker.prototype.postMessage as (...args: unknown[]) => void;
    const waiting: [Worker, unknown[]][] = [];
    // The name of a window outlives the page.
    let isHeld = window.name === 'held';
    Worker.prototype.postMessage = function (...args: unknown[]) {
      if (isHeld) waiting.push([this, args]);
      else send(this, args);
    };
    /** Questions without an answer so far. */
    const open = new Set<number>();
    const send = (worker: Worker, args: unknown[]) => {
      const { type, id } = args[0] as { type: string; id: number };
      if (type === 'call') {
        open.add(id);
        worker.addEventListener('message', function listen({ data }: MessageEvent) {
          if (data.id !== id || !['result', 'error'].includes(data.type)) return;
          worker.removeEventListener('message', listen);
          open.delete(id);
        });
      }
      post.apply(worker, args);
    };
    const allAnswered = async () => {
      while (open.size > 0) await new Promise((done) => setTimeout(done));
    };
    /** Lets the next message through. Returns what was asked. */
    const letOneIn = async () => {
      const [worker, args] = waiting.shift()!;
      send(worker, args);
      await allAnswered();
      return (args[0] as { name?: string }).name;
    };

    /** Everything to press or to write in: where it stands on the page and in the window, and whether a press there hits it. */
    const places = () => {
      const found = new Map<Element, { name: string; onPage: [number, number]; inWindow: [number, number]; isHit: boolean }>();
      for (const element of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary')) {
        const { left, top: seenAt, width, height } = element.getBoundingClientRect();
        const { visibility, transform } = getComputedStyle(element);
        if (height === 0 || element.closest(mayMove) || visibility === 'hidden') continue;
        // A button that cannot be pressed lies flat on the paper, a few pixels lower than it stands otherwise.
        const top = seenAt - new DOMMatrix(transform).f;
        const label = (element as HTMLInputElement).labels?.[0];
        // Without its hint, which may say something else after an answer.
        const labelled = label?.textContent.replace(label.querySelector('.field-hint')?.textContent ?? '', '');
        const name = (element.getAttribute('aria-label') ?? (element.textContent || labelled) ?? '').trim();
        // In a dialog that is scrolled, the page itself is not.
        const scrolled = element.closest('dialog') ?? document.documentElement;
        const hit = document.elementFromPoint(left + width / 2, top + height / 2);
        found.set(element, {
          name,
          onPage: [left + scrolled.scrollLeft, top + scrolled.scrollTop],
          inWindow: [left, top],
          isHit: hit !== null && (element.contains(hit) || hit.contains(element)),
        });
      }
      return found;
    };
    /** How far something has moved on the page, or in the window when it was in sight there. Null when it has not. */
    const wayOf = (before: [number, number], now: [number, number]) => {
      const way = now.map((place, index) => Math.round(place - before[index]!));
      return way.some((distance) => Math.abs(distance) > 2) ? way.join(', ') : null;
    };
    /** Waits until nothing has changed for three pictures. */
    const rest = async () => {
      for (let same = 0, last = ''; same < 3; ) {
        await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
        const now = JSON.stringify([...places().values()]);
        same = now === last ? same + 1 : 0;
        last = now;
      }
      return places();
    };
    const answers = {
      async hold() {
        await allAnswered();
        isHeld = true;
        window.name = 'held';
      },
      letOneIn,
      async letIn(until: string) {
        const moves: string[] = [];
        let before = await rest();
        while (waiting.length > 0 || !document.querySelector(until) || document.querySelector('.boot, .screen-wait')) {
          const asked = waiting.length > 0 ? await letOneIn() : 'nothing asked';
          const now = await rest();
          for (const [element, { name, onPage, inWindow, isHit }] of now) {
            const place = before.get(element);
            // Another name: it has become something else, such as the answer to another question.
            if (place?.name !== name) continue;
            const [way, seen] = [wayOf(place.onPage, onPage), place.isHit && wayOf(place.inWindow, inWindow)];
            if (way) moves.push(`${asked}: “${name}” by ${way}`);
            else if (seen) moves.push(`${asked}: “${name}” by ${seen} in the window`);
            else if (place.isHit && !isHit) moves.push(`${asked}: “${name}” is covered`);
          }
          before = now;
        }
        isHeld = false;
        window.name = '';
        return moves;
      },
    };
    Object.assign(window, { answers });
  }, MAY_MOVE);

/** Does something, then lets the answers in that it needs. Nothing that is there by then may move. */
async function expectStill(page: Page, what: string, act: () => Promise<unknown>, until = 'main h1'): Promise<void> {
  await test.step(what, async () => {
    await page.evaluate(() => answers.hold());
    await act();
    expect.soft(await page.evaluate((selector) => answers.letIn(selector), until), what).toEqual([]);
  });
}

/** The strictest case: nothing at all is known about the project yet. */
const expectStillAfterLoading = (page: Page, what: string) => expectStill(page, `${what}, loaded again`, () => page.reload());

/** Presses something that stays. Safari gives it no focus, so that it can be among what waits by mistake. */
async function pressAndSee(what: Locator): Promise<void> {
  await what.click();
  await expect(what).toBeVisible();
}

const YORUBA_LANGUAGE = { ...defaultLanguage('yo'), name: 'Yorùbá', englishName: 'Yoruba' };
const projectWith = (text: string): Project => ({
  ...createProject(YORUBA_LANGUAGE, { title: 'Ìwé' }), sources: [newSource({ title: 'Text', text }, YORUBA_LANGUAGE)],
});

/** So many words that all take the same endings: balu, baluno, baluka, balushi, and so on. */
const regular = (count: number) =>
  projectWith([...'bdfgklmrst'].flatMap((first) => [...'aeiou'].map((second) => `${first}${second}lu`)).slice(0, count)
    .flatMap((word) => [word, `${word}no`, `${word}ka`, `${word}shi`]).join(' '));

/** Writes a text that is still to be added. */
async function writeText(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.getByRole('dialog').getByLabel('The text').fill(text);
}

/** Teaches a word, and accepts so many times what is on the screen. */
async function teach(page: Page, base: string, forms: string[], times = 0): Promise<void> {
  await page.getByRole('textbox', { name: 'One word' }).fill(base);
  for (const [index, form] of forms.entries()) await page.getByRole('textbox', { name: `Form ${index + 1}` }).fill(form);
  await page.getByRole('button', { name: 'Find words that behave alike' }).click();
  for (let time = 0; time < times; time++) {
    await page.locator('.alike .button-primary').click();
    await expect(page.locator('.rest')).toContainText(time === 0 ? 'You have looked at 9' : 'You looked at 17');
  }
}

for (const [screen, width, height] of [['a wide screen', 1280, 900], ['a phone', 390, 844]] as const) {
  test.describe(`what comes late moves nothing on ${screen}:`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => {
      // One answer after the other, with a look at everything after each.
      test.slow();
      await watch(page);
    });

    test('the places of a project', async ({ page }) => {
      await page.goto('./');
      await expectStill(page, 'the example, opened', () => page.getByRole('button', { name: EXAMPLE }).click(), '.ask-word');
      for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
        await goToPlace(page, place);
        await expectStillAfterLoading(page, place);
      }
    });

    test('words, and what they become', async ({ page }) => {
      await openExample(page);
      await expectStill(page, 'all words', () => page.getByRole('button', { name: 'All words' }).click(), '.word-row-word');
      await expectStill(page, 'one by one', () => page.getByRole('button', { name: 'One by one' }).click(), '.ask-word');
      const answers = page.locator('.ask-answers');
      await expectStill(page, 'put off', () => answers.getByRole('button', { name: 'Later' }).click(), '.words-effect p:not([data-hidden]) button');
      await expectStill(page, 'refused', () => answers.getByRole('button', { name: 'No' }).click());
      await expectStill(page, 'those put off', () => page.getByRole('button', { name: 'Look at it now' }).click(), '.ask-word');
      await page.goto(`${page.url()}?word=with`);
      await expect(page.locator('.ask-word')).toHaveText('with');
      await expectStill(page, 'one with odd letters', () => answers.getByRole('button', { name: 'No' }).click(), '.ask-similar');

      await goToPlace(page, 'endings');
      await page.getByRole('button', { name: 'tala', exact: true }).click();
      for (const form of ['talano', 'talan']) await page.getByRole('button', { name: form, exact: true }).click();
      const find = page.getByRole('button', { name: 'Find words that behave alike' });
      await expectStill(page, 'words that behave alike', () => find.click(), '.form-grid');
      await expectStill(page, 'the next ones', () => page.locator('.alike .button-primary').click(), '.form-grid');
      await expectStill(page, 'those after them', () => page.locator('.alike .button-primary').click(), '.rest .button');
      await expectStill(page, 'switched off', () => page.getByRole('checkbox', { name: 'Use it in the dictionary' }).uncheck());
      await expectStillAfterLoading(page, 'what was taught');
      await page.getByRole('button', { name: 'tala', exact: true }).click();
      await expectStill(page, 'what is to be changed', () => page.getByRole('button', { name: 'Change name or forms' }).click(), '.teach');
    });

    test('an ending, up to its last word and back', async ({ page }) => {
      const many = page.getByRole('button', { name: /without looking$/ });
      const forms = ['baluno', 'baluka', 'balushi'];
      await openProject(page, regular(12), 'endings');
      await teach(page, 'balu', forms);
      await expectStill(page, 'all but three', () => page.getByRole('button', { name: 'Accept 8 words' }).click());

      await openProject(page, regular(30), 'endings');
      await teach(page, 'balu', forms, 2);
      await expectStill(page, 'all the rest', () => many.click());
      await expectStill(page, 'taken back', () => page.keyboard.press('ControlOrMeta+z'), '.form-grid');

      await openExample(page);
      await goToPlace(page, 'endings');
      await teach(page, 'tala', ['talano', 'talaka', 'talan'], 2);
      await expectStill(page, 'most of the rest', () => many.click());
      await expectStill(page, 'switched off', () => pressAndSee(page.getByRole('checkbox', { name: 'Use it in the dictionary' })));
    });

    test('forms that somebody writes before their word has been looked up', async ({ page }) => {
      await openProject(page, regular(12), 'endings');
      const form = page.getByRole('textbox', { name: 'Form 1' });
      const suggested = page.locator('.teach-forms .picks');
      await expectStill(page, 'a word and its form', async () => {
        await page.getByRole('textbox', { name: 'One word' }).fill('balu');
        await form.fill('baluno');
      }, '.teach-forms');
      await expect(suggested).toHaveCount(0);
      await page.getByRole('button', { name: 'Show words from your texts' }).click();
      await expect(suggested.getByRole('button').first()).toBeFocused();
      await suggested.getByRole('button', { name: 'baluka', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Form 2' })).toHaveValue('baluka');
    });

    test('a lesson that somebody has begun', async ({ page }) => {
      await openProject(page, regular(12), 'endings');
      await page.getByRole('textbox', { name: 'One word' }).fill('balu');
      await page.getByRole('textbox', { name: 'Form 1' }).fill('baluno');
      await goToPlace(page, 'words');
      await expectStill(page, 'back at it', () => goToPlace(page, 'endings'), '.teach-forms');
      await expect(page.getByRole('textbox', { name: 'Form 1' })).toHaveValue('baluno');
    });

    test('an ending that the texts suggest', async ({ page }) => {
      await openExample(page);
      await goToPlace(page, 'endings');
      const suggestions = page.getByText('Endings that may be hidden in your texts');
      const teachIt = page.locator('.suggestion').first().getByRole('button', { name: /^Yes, teach it with/ });
      await suggestions.click();
      await expect(teachIt).toBeVisible();
      await expectStill(page, 'taught', () => teachIt.click(), '.teach input');
      await expect(page.getByRole('textbox', { name: 'Form 2' })).toBeFocused();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await suggestions.click();
      await expect(teachIt).toBeVisible();
      const menu = page.getByRole('button', { name: 'Menu' });
      await expectStill(page, 'taught, with a look at the menu', () => teachIt.click().then(() => menu.focus()), '.teach input');
      await expect(menu).toBeFocused();
    });

    test('the last word, and back from it', async ({ page }) => {
      await openProject(page, projectWith('Ilé ilé ilé. Ọjà wa.'));
      const answer = (name: string) => page.locator('.ask-answers').getByRole('button', { name }).click();
      await answer('Yes');
      await expectStill(page, 'answered', () => answer('Yes'), '.finished');
      await expectStill(page, 'taken back', () => page.keyboard.press('u'), '.ask-word');
      await expectStill(page, 'put off', () => answer('Later'), '.finished');
      await expectStill(page, 'looked at', () => page.getByRole('button', { name: 'Look at it now' }).click(), '.ask-word');
      await expectStill(page, 'passed by', () => page.getByRole('button', { name: 'Next word' }).click(), '.finished');
      const number = page.getByRole('spinbutton');
      await expectStill(page, 'a stricter rule', () => number.fill('5').then(() => number.press('Enter')));
      await expect(page.locator('.finished').getByRole('button', { name: 'Back to the others' })).toBeVisible();
    });

    test('the list of words', async ({ page }) => {
      await openExample(page);
      await page.getByRole('button', { name: 'All words' }).click();
      await page.getByLabel('Show').selectOption('open');
      await expect(page.locator('.word-row-standing:not([data-standing=open])')).toHaveCount(0);
      await page.getByRole('checkbox', { name: /^Select “/ }).first().check();
      const words = page.locator('.word-row-word');
      const before = await words.allTextContents();
      await expectStill(page, 'one accepted', () => page.getByRole('button', { name: 'Accept 1 word' }).click());
      // Also the one that has its answer now is still in its row, or the others would have moved up.
      expect(await words.allTextContents()).toEqual(before);

      const search = page.getByLabel('Search');
      await expectStill(page, 'a search that finds nothing', () => search.fill('xqx'));
      await expect(words).toHaveCount(0);
      await expectStill(page, 'and is taken away', () => search.fill(''), '.word-row-word');
      await page.getByRole('button', { name: /^Select all/ }).click();
      await expectStill(page, 'all of them kept out', () => page.getByRole('button', { name: /^Keep out \d+ words$/ }).click(), '[data-standing=no]');
    });

    test('words that come back after the last one', async ({ page }) => {
      await openProject(page, projectWith('Ilé wa dára. Ọjà náà tóbi. '.repeat(4)));
      await expect(page.locator('.finished')).toBeVisible();
      const number = page.getByRole('spinbutton');
      const setRule = async (from: string) => {
        await number.fill(from);
        await number.press('Enter');
      };
      await expectStill(page, 'a stricter rule', () => setRule('5'), '.finished > .turns > :nth-child(2):not([data-hidden])');
      await expectStill(page, 'the one from before', () => setRule('3'), '.finished > .turns > :first-child:not([data-hidden])');
      await expectStill(page, 'no rule', () => page.getByRole('checkbox', { name: 'Accept frequent words without asking' }).uncheck());
      await expectStill(page, 'and on', () => page.getByRole('button', { name: 'Go on' }).click(), '.ask-word');
    });

    test('the rule, and what it brings', async ({ page }) => {
      await openExample(page);
      const rule = page.getByRole('checkbox', { name: 'Accept frequent words without asking' });
      await expect(page.locator('.seen-twice')).toBeVisible();
      await expectStill(page, 'no rule', () => rule.uncheck());
      await expectStill(page, 'the rule again', () => rule.check(), '.seen-twice');
      const number = page.getByRole('spinbutton');
      for (const [from, until] of [['2', 'main h1'], ['5', 'main h1'], ['3', '.seen-twice']] as const) {
        await expectStill(page, `from ${from} on`, async () => {
          await number.fill(from);
          await number.press('Enter');
        }, until);
      }
    });

    test('letters, and what a change would do', async ({ page }) => {
      await openTroubledLetters(page);
      await page.locator('.alphabet button').first().click();
      const letter = page.locator('.letter-detail');
      await letter.getByRole('button', { name: 'It was meant to be another letter' }).click();
      await letter.getByRole('textbox').fill('о');
      await expectStill(page, 'another letter', () => letter.getByRole('button', { name: 'Show what changes' }).click(), '.effect-examples');
      const apostrophe = page.getByRole('combobox', { name: 'Write it in the dictionary as' });
      for (const sign of ['ʼ', '’']) {
        await expectStill(page, `the apostrophe as ${sign}`, () => apostrophe.selectOption(sign), '.letter-setting .effect');
      }
    });

    test('letters that need an answer', async ({ page }) => {
      await openTroubledLetters(page);
      const alike = page.locator('.letter-setting').filter({ hasText: 'Letters that look alike' });
      await alike.getByRole('checkbox').uncheck();
      await alike.getByRole('button', { name: /^Change \d+ places$/ }).click();
      const belongs = page.getByRole('button', { name: 'It belongs to the language' });
      await expect(belongs).toHaveCount(2);
      await expectStill(page, 'one belongs to the language', () => belongs.first().click());
      await page.getByRole('button', { name: 'Keep these words out' }).first().click();
      await expectStill(page, 'words are kept out', () => page.getByRole('button', { name: /^Keep \d+ words? out$/ }).click());
      await page.getByRole('combobox', { name: 'Write it in the dictionary as' }).selectOption('ʼ');
      await expect(page.locator('.letter-setting .effect-examples')).toBeVisible();
      await expectStill(page, 'something else, with a preview open', () => pressAndSee(page.getByRole('checkbox', { name: 'Accept them when all their parts are known' })));
    });

    test('letters that get an answer while a preview is open', async ({ page }) => {
      await openProject(page, projectWith("Ilé wa dára. Об'єкт náà tóbi."), 'letters');
      await page.getByRole('combobox', { name: 'Write it in the dictionary as' }).selectOption('ʼ');
      await expect(page.locator('.letter-setting .effect-examples')).toBeVisible();
      await page.getByRole('button', { name: 'Keep these words out' }).click();
      await expectStill(page, 'words are kept out', () => page.getByRole('button', { name: 'Keep 1 word out' }).click());
      // The preview takes a line more to say this.
      await expect(page.getByText('1 answer you have given moves to the new spelling')).toBeVisible();
    });

    test('a text, while it is checked', async ({ page }) => {
      await openExample(page);
      await goToPlace(page, 'try');
      const box = page.getByRole('textbox', { name: /^Your text in/ });
      await expectStill(page, 'one word', () => box.fill('zzyx'));
      await expectStill(page, 'many words', () => box.fill('Baltu Halvar abret oketa novi zzyx. Nelami doant ovono ile shurino, xyzz ile. '.repeat(20)));
      await expectStill(page, 'a word looked up', () => page.locator('.try-side').getByRole('button', { name: 'zzyx' }).click(), '.try-popover');
      await expectStill(page, 'and added', () => page.getByRole('button', { name: 'Add “zzyx” to the word list' }).click(), '.try-added');
      const scrolled = () => page.evaluate(() => scrollY);
      let end = 0;
      await expectStill(page, 'another one, and read on', async () => {
        await page.locator('.try-side').getByRole('button', { name: 'xyzz' }).click();
        await expect(page.locator('.try-popover')).toBeVisible();
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        end = await scrolled();
      }, '.try-popover');
      expect(await scrolled()).toBe(end);
      await expectStill(page, 'nothing any more', () => box.fill(''));
    });

    test('copies that disagree', async ({ page }) => {
      await openDisagreeing(page);
      await expectStillAfterLoading(page, 'differences');
      const sides = page.locator('.side .button');
      await expectStill(page, 'the next one', () => sides.first().click(), '.in-texts:not([data-hidden])');
      await expectStill(page, 'and the one after it', () => sides.last().click(), '.in-texts:not([data-hidden])');
    });

    test('a project without text, and its first one', async ({ page }) => {
      await makeProject(page, 'yor', 'Yorùbá');
      await expectStillAfterLoading(page, 'texts');
      // The lines above the texts break elsewhere on a phone that is a little wider.
      for (const across of width < 412 ? [width, 412] : [width]) {
        await page.setViewportSize({ width: across, height });
        await writeText(page, 'Ilé wa dára. Ọjà náà tóbi.');
        await expectStill(page, `the first text at ${across}`, () => page.getByRole('button', { name: 'Add this text' }).click(), '.text-row');
        await expectStill(page, 'taken out again', () => page.getByRole('button', { name: /^Remove/ }).click());
      }
    });

    test('more texts, and fewer', async ({ page }) => {
      const add = () => page.getByRole('button', { name: 'Add this text' }).click();
      const remove = () => page.getByRole('button', { name: /^Remove/ }).last().click();
      await openProject(page, projectWith('Ilé wa dára. Ọjà náà tóbi. Ọmọ náà ń ṣeré. '.repeat(450)), 'texts');
      await writeText(page, 'Gbogbo ènìyàn ni a bí ní òmìnira. '.repeat(40));
      await expectStill(page, 'a second one', add, '.text-row + .text-row');
      // With this one there is enough to measure with, and something else is said.
      await writeText(page, 'Iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba. '.repeat(50));
      await expectStill(page, 'a third one', add, '.text-row + .text-row + .text-row');
      await expectStill(page, 'without the third one', remove);
      await expectStill(page, 'without the second one', remove);
    });

    test('a good dictionary, and one with something to remark', async ({ page }) => {
      const good = projectWith('Ilé wa dára. Ọjà náà tóbi. Ọmọ náà ń ṣeré. '.repeat(700));
      const [first] = good.sources as [Source];
      await openProject(page, good, 'home');
      await expectStillAfterLoading(page, 'home');
      const { text: _, ...missing } = newSource({ title: 'Another', text: `${first.text} Àwọn ọmọ.` }, YORUBA_LANGUAGE);
      await openProject(page, { ...good, sources: [first, missing] }, 'texts');
      await expectStillAfterLoading(page, 'texts, one of which is missing');
      // As when somebody has changed the file outside the program.
      await openProject(page, { ...good, sources: [{ ...first, sha256: '0'.repeat(64) }] }, 'home');
      await expect(page.getByRole('heading', { name: 'What the program noticed' })).toBeVisible();
      await expectStillAfterLoading(page, 'home, with a remark');
    });

    test('a dictionary to repair', async ({ page }) => {
      await page.goto('./#/repair');
      await expect(page.locator('.repair .file-drop')).toBeVisible();
      await expectStill(page, 'opened', () => chooseDictionary(page, loose('yo', YORUBA)), '.repair-effect > :not([data-hidden])');
      await expectStill(page, 'put right', async () => {
        await page.getByRole('button', { name: /^Put right what is safe/ }).click();
        // What the button was pressed for. It changes the page as a whole.
        await page.evaluate(() => answers.letOneIn());
      });
    });
  });
}

test('what comes late moves nothing on a tablet that is held upright', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 768, height: 1024 });
  await watch(page);
  await page.goto('./');
  await expectStill(page, 'the example, opened', () => page.getByRole('button', { name: EXAMPLE }).click(), '.ask-word');
  await expectStill(page, 'the page, unfolded', () => page.getByRole('button', { name: 'Show the page' }).click(), '[data-here]');
  await expectStill(page, 'refused', () => page.locator('.ask-answers').getByRole('button', { name: 'No' }).click());
  await expectStillAfterLoading(page, 'words');
});

test.describe('what comes late takes nothing away that somebody types:', () => {
  test.beforeEach(({ page }) => watch(page));

  test('a passage from the texts', async ({ page }) => {
    await openExample(page);
    await goToPlace(page, 'try');
    const box = page.getByRole('textbox', { name: /^Your text in/ });
    await expectStill(page, 'a passage', async () => {
      await page.getByRole('button', { name: 'Put in a passage from my texts' }).click();
      await box.fill('Baltu ');
    });
    await expect(box).toHaveValue('Baltu ');
  });

  test('another word, chosen on the page before', async ({ page }) => {
    await openExample(page);
    const asked = await page.locator('.ask-word').innerText();
    const field = page.getByRole('textbox', { name: 'It should be' });
    await expectStill(page, 'another word', async () => {
      await page.locator('.page-sheet a.page-word[href]').nth(4).click();
      await page.getByRole('button', { name: 'Write what it should be' }).click();
      await field.fill('talori');
    });
    await expect(field).toHaveValue('talori');
    await expect(page.locator('.ask-word')).toHaveText(asked);
  });
});

test.describe('nothing comes up before', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      // The app waits half a second at most, which is right for people, and too short for a computer that runs many tests at once.
      const { setTimeout } = window;
      window.setTimeout = ((work: () => void, after = 0) => setTimeout(work, after === 500 ? 60_000 : after)) as typeof window.setTimeout;
    }),
  );

  /** Notes something at the moment when a part of the app comes up. */
  const noteAtFirst = (page: Page, part: string, look: () => number) =>
    page.addInitScript(`new MutationObserver((_, observer) => {
      if (!document.querySelector('${part}')) return;
      observer.disconnect();
      document.documentElement.dataset.atFirst = (${look})();
    }).observe(document, { childList: true, subtree: true });`);
  const loadedFonts = () => [...document.fonts].filter(({ status }) => status === 'loaded').length;

  test('the list of projects', async ({ page }) => {
    await openExample(page);
    const project = page.url();
    await noteAtFirst(page, '.opening', () => document.querySelectorAll('.project').length);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-at-first', '1');
    // Also when the app was not opened there.
    await page.goto(project);
    await expect(page.locator('.ask-word')).toBeVisible();
    await page.reload();
    await expect(page.locator('.ask-word')).toBeVisible();
    await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-at-first', '1');
  });

  test.describe('its letters:', () => {
    // It would fetch the fonts itself, where a test cannot see it.
    test.use({ serviceWorkers: 'block' });
    const fonts = new Set<string>();
    test.beforeEach(async ({ page }) => {
      fonts.clear();
      await page.route('**/*.woff2', async (route) => {
        fonts.add(route.request().url().split('/').at(-1)!);
        await new Promise((done) => setTimeout(done, 150));
        await route.continue();
      });
    });

    test('the front page, which needs only the first ones', async ({ page }) => {
      await noteAtFirst(page, '.opening', loadedFonts);
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-at-first', '2');
      await page.evaluate(() => document.fonts.ready);
      expect([...fonts].toSorted()).toEqual(['FirstLetters-Bold.woff2', 'FirstLetters-Regular.woff2']);
    });

    test('a project in a language that needs others', async ({ page }) => {
      const language = { ...defaultLanguage('ee'), name: 'Eʋegbe' };
      const text = 'Ɖevi la ƒo nu kple ŋutsu ɖeka.';
      await noteAtFirst(page, '.workspace', loadedFonts);
      await openProject(page, { ...createProject(language, { title: 'Agbalẽ' }), sources: [newSource({ title: 'Text', text }, language)] });
      await expect(page.locator('html')).toHaveAttribute('data-at-first', '4');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-at-first', '4');
    });
  });
});
