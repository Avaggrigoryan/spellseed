import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { openDisagreeing } from './disagreeing.ts';
import { EXAMPLE, expect, goToPlace, makeProject, openExample, openProject, test } from './support.ts';
import { chooseDictionary, loose, YORUBA } from './troubled-dictionaries.ts';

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

    /** Everything to press or to write in, and where it stands on the page. */
    const places = () => {
      const found = new Map<Element, { name: string; left: number; top: number }>();
      for (const element of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary')) {
        const { left, top, height } = element.getBoundingClientRect();
        if (height === 0 || element.closest(mayMove) || getComputedStyle(element).visibility === 'hidden') continue;
        const name = (element.getAttribute('aria-label') ?? (element.textContent || (element as HTMLInputElement).labels?.[0]?.textContent) ?? '').trim();
        // In a dialog that is scrolled, the page itself is not.
        const scrolled = element.closest('dialog') ?? document.documentElement;
        found.set(element, { name, left: left + scrolled.scrollLeft, top: top + scrolled.scrollTop });
      }
      return found;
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
          for (const [element, { name, left, top }] of now) {
            const place = before.get(element);
            // Another name: it has become something else, such as the answer to another question.
            if (place?.name !== name) continue;
            const [x, y] = [Math.round(left - place.left), Math.round(top - place.top)];
            if (Math.abs(x) > 2 || Math.abs(y) > 2) moves.push(`${asked}: “${name}” by ${x}, ${y}`);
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

for (const [screen, width, height] of [['a wide screen', 1280, 900], ['a phone', 390, 844]] as const) {
  test.describe(`what comes late moves nothing on ${screen}:`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(({ page }) => watch(page));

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
      await expectStill(page, 'put off', () => answers.getByRole('button', { name: 'Later' }).click(), '.words-effect button');
      await expectStill(page, 'refused', () => answers.getByRole('button', { name: 'No' }).click());
      await expectStill(page, 'those put off', () => page.getByRole('button', { name: 'Look at it now' }).click(), '.ask-word');

      await goToPlace(page, 'endings');
      await page.getByRole('button', { name: 'tala', exact: true }).click();
      for (const form of ['talano', 'talan']) await page.getByRole('button', { name: form, exact: true }).click();
      const find = page.getByRole('button', { name: 'Find words that behave alike' });
      await expectStill(page, 'words that behave alike', () => find.click(), '.form-grid');
      await expectStill(page, 'the next ones', () => page.locator('.alike .button-primary').click(), '.form-grid');
      await expectStill(page, 'switched off', () => page.getByRole('checkbox', { name: 'Use it in the dictionary' }).uncheck());
      await expectStillAfterLoading(page, 'what was taught');
    });

    test('a text, while it is checked', async ({ page }) => {
      await openExample(page);
      await goToPlace(page, 'try');
      const box = page.getByRole('textbox', { name: /^Your text in/ });
      await expectStill(page, 'one word', () => box.fill('zzyx'));
      await expectStill(page, 'many words', () => box.fill('Baltu Halvar abret oketa novi zzyx. Nelami doant ovono ile shurino, xyzz ile. '.repeat(20)));
      await expectStill(page, 'a word looked up', () => page.locator('.try-side').getByRole('button', { name: 'zzyx' }).click(), '.try-popover');
      await expectStill(page, 'and added', () => page.getByRole('button', { name: 'Add “zzyx” to the word list' }).click(), '.try-added');
      await expectStill(page, 'nothing any more', () => box.fill(''));
    });

    test('copies that disagree', async ({ page }) => {
      await openDisagreeing(page);
      await expectStillAfterLoading(page, 'differences');
    });

    test('a project without text, and a good dictionary', async ({ page }) => {
      await makeProject(page, 'yor', 'Yorùbá');
      await expectStillAfterLoading(page, 'texts');
      const language = { ...defaultLanguage('yo'), name: 'Yorùbá' };
      const text = 'Ilé wa dára. Ọjà náà tóbi. Ọmọ náà ń ṣeré. '.repeat(700);
      await openProject(page, { ...createProject(language, { title: 'Ìwé' }), sources: [newSource({ title: 'Text', text }, language)] }, 'home');
      await expectStillAfterLoading(page, 'home');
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

test.describe('the front page does not come up before', () => {
  /** Notes something at the moment when the front page comes up. */
  const noteAtFirst = (page: Page, look: () => number) =>
    page.addInitScript(`new MutationObserver((_, observer) => {
      if (!document.querySelector('.opening')) return;
      observer.disconnect();
      document.documentElement.dataset.atFirst = (${look})();
    }).observe(document, { childList: true, subtree: true });`);

  test('the list of projects', async ({ page }) => {
    await openExample(page);
    await noteAtFirst(page, () => document.querySelectorAll('.project').length);
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-at-first', '1');
  });

  test.describe('', () => {
    // It would fetch the fonts itself, where a test cannot see it.
    test.use({ serviceWorkers: 'block' });
    test('its letters, and needs no others', async ({ page }) => {
      const fonts = new Set<string>();
      await page.route('**/*.woff2', async (route) => {
        fonts.add(route.request().url().split('/').at(-1)!);
        await new Promise((done) => setTimeout(done, 150));
        await route.continue();
      });
      await noteAtFirst(page, () => [...document.fonts].filter(({ status }) => status === 'loaded').length);
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-at-first', '2');
      await page.evaluate(() => document.fonts.ready);
      expect([...fonts].toSorted()).toEqual(['FirstLetters-Bold.woff2', 'FirstLetters-Regular.woff2']);
    });
  });
});
