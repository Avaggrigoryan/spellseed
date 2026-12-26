# The web app, for people who build on it

`docs/DESIGN.md` says how the app should look, sound and behave. This page says where things are and how to add to them.

    npm run dev          the app at http://localhost:5173, reloading while you type
    npm run build:web    the finished app in apps/web/dist
    npm run e2e          builds it and tests it in Chromium (port 4317), or with E2E_BROWSER=firefox or webkit in that
    npx vitest run apps/web

Open `#/kit` first. It shows every component in every state. Its language menu has two settings for contributors:
Arabic turns everything around, and the pseudo language makes texts longer and puts them between ⟦ and ⟧, so that a text
without brackets is one that translators cannot reach.

## Where things are

    apps/web/
      index.html                content policy, icons, preloaded fonts
      build/                    for Vite: the service worker's file list, the order of the style layers, the share translated
      scripts/                  make src/data and public/icons again (run by hand, results are committed)
      src/
        main.tsx, app.tsx       start, and which address shows which screen
        router.ts               addresses: #/new, #/project/<id>/words, ...
        offline.ts              registers the service worker, offers new versions
        service-worker.ts       keeps the whole app on the device
        typeface.ts             has the letters there before the text
        styles/                 tokens.css (colours, sizes, durations), base.css
        ui/                     components, imported from ui/index.ts
        i18n/                   t() and tx(); en/*.json is the source, one file per place
        state/                  the open project, undo, saving, files
        worker/                 everything that takes longer than a moment
        screens/front, new, project/{texts,letters,words,endings,try,home}, repair, about, kit
      test/                     unit tests, without a browser
    e2e/                        tests in a real browser

## The project

There is one open project, `store.project.value`. It is never changed in place: every change makes a new object and
keeps what did not change, so `===` tells whether something is new.

    import { store } from '../../state/index.ts';

    store.decide([{ word: 'ọmọ', verdict: 'yes' }], { key: 'words.stepAccept', values: { word: 'ọmọ' } });
    store.edit({ set: { info: { ...project.info, title } } }, { key: 'home.stepTitle' });

- `decide` is for verdicts, `edit` for everything else. One call is one step for undo. The label is a message key; it
  completes "Undone: ...". Write it as a noun phrase: "accepting “ọmọ”".
- Saving to IndexedDB, undo, and the worker's copy follow by themselves. Do not keep a second copy in a component.
- `project.report` is dropped as soon as something changes that a measurement depends on. Store it with
  `store.edit({ set: { report } }, label)` after measuring.
- A button that takes one step back calls `undoStep(label)` from `screens/project/steps.ts`; a message offers it with
  `offerUndo()`, and goes when that step or the project does. When other steps have come after that one, the button says so
  and takes nothing back.
- A step may need something from the worker first. Wait for it with `forStep(...)`, which gives null when another project is
  open by then.
- A project is open in one window at a time. Opening it in another takes it over.
- When the browser refuses to store a project, it stays in `store.unsaved`, also after it was closed, until it could be
  stored. `store.wouldLose` is what makes the browser ask before the page is closed.

Reading a signal's `.value` while rendering is all it takes for a component to follow it.

## Add a call to the worker

Add one line to the table of its place in `src/worker/calls/`, which `src/worker/calls.ts` puts together:

    suggestions: ({ view }, { word }: { word: string }) => findNeighbours(view.lexicon, word),

and call it, typed from the table:

    const found = await worker.call('suggestions', { word });

- `project` and `view` are the open project as it was when the call was made. `view` holds what is expensive to work out
  (word list, suspicions, states, coverage) and works each part out only once per change. If a new part is needed by
  several calls, add it to `view.ts` in the same way.
- Arguments and results are copied between threads. Send a slice of a list, not all of it. A few thousand words that a
  button is about are fine, so that it can work at once.
- Something long should `await progress(done, total)` every few hundred items. That reports progress and is the moment
  at which it can be cancelled:

      worker.call('measure', undefined, { signal: abort.signal, onProgress: (done, total) => ... })

  A cancelled call rejects with an `AbortError`. If it does not listen and others wait, the worker is replaced after a
  second and the waiting calls start again in the new one.
- For something a screen always shows, use `useLive`. It asks again when the question changes, keeps the last answer
  meanwhile, and never has more than one call under way:

      const rows = useLive(
        () => store.project.value && { from: from.value, count: 50 },
        (question) => worker.call('wordRows', question),
      );
      rows.value.value; rows.busy.value; rows.error.value

  A new list is a new question, even with the same words in it. So when an answer changes a signal that the question
  reads, change it only when there is something new. Otherwise the place asks without end. `rest.spec.ts` watches for that.

  The last answer may be about a project or a word from before. Compare it with what is there now before you say something
  because of it, such as that no word is left. `isLatest()` tells whether no other answer is on its way.

`overview` in `state/index.ts` is such a value for the whole app: word counts, states and the known share.

"Repair a dictionary" works without a project. `screens/repair/state.ts` holds the opened files, which never change, and
the list of what was done to them; the worker works out the new files from both (`worker/dictionary.ts`). So undo is the
list without its last step.

## Lead to a word

The place "Words" can be opened at one word. The underlined words of "The page" are such links:

    href({ name: 'project', id, place: 'words', word })         "#/project/<id>/words?word=%E1%BB%8Dm%E1%BB%8D"

`route.value.word` holds it, in any script and with any sign in it. `pageWord` in `state/page-word.ts` goes the other way:
a place sets it to the word it is about, "The page" marks it and turns to a passage where it stands. Set it to null when
the place is left.

## Add to a place, or add a screen

The six places live in `screens/project/<place>/`. Each gets the `project` and starts with `<PlaceHead>`; while there is
nothing to work on it shows `<NeedsText>`. The bar, the tabs, the standing notes and "The page" come from `Workspace.tsx`.

A new screen outside a project needs three things: a name in `router.ts`, a case in `app.tsx` with `lazyScreen(...)`, and
a component that renders `<PageHead />` and `<Main>`. `Main` takes the focus when the screen changes; every screen has one,
with one `h1`.

When a button goes away with what it did, `ui/keep-focus.ts` takes the keyboard to the nearest thing that is left: a
line marked `data-focus-stop`, or the heading of that part. If you know a better place, set the focus there yourself, in
`useLayoutEffect` or with `focusSoon()`. In a list where every row has several buttons, that is the same button of the next
row, because people press Enter again without looking. Otherwise there is nothing to do, but a test in `keyboard.spec.ts`
is worth it.

Preact runs `useEffect` only after the screen has been painted, and on a slow computer that can be a good while after.
Whoever sees something can use it before that. So what listens to the person, moves the focus, opens a dialog or scrolls
belongs in `useLayoutEffect`; `effects.test.ts` watches for that. The same goes for the end of a component that still has
something to put into the project: with `useEffect` it would come after the project was closed.

An answer of the worker can take seconds, and nothing that is on the page by then may move when it comes: somebody may be
about to press it. In Safari above all, where the page does not make up for what comes in above. So what comes late

- keeps its room from the start, as in `home/Cover.tsx` and `endings/Facts.tsx`: `class="turns"` puts several things in one
  place, as large as the largest, and `data-hidden` keeps the room of something that is not to be seen,
- or lets everything below come up together with it, as in `words.css`. What somebody is using has to stay even then,
  because it would lose the focus: `~ :not(:focus-within)`. Hide what was there before with `visibility`, as in
  `letters.css`: with `display` the page would get shorter, and scroll. Safari gives no focus to a button that is clicked, so
  whatever was pressed must not be among what waits,
- or comes up below everything else.

Four more things move a page:

- Browsers hold still what is on top of the window. Something that stays there while the page scrolls, or that changes with
  every answer, needs `overflow-anchor: none`. Otherwise all the rest moves along with it.
- A page that gets shorter is scrolled back when somebody has read to its end.
- On a phone `dvh` changes while somebody scrolls. The height of a box in the page is measured in `svh`.
- Safari's engine scrolls to a field that has only just been put in, even with `focus({ preventScroll: true })`, because it
  does not know yet where that stands. Ask for `getBoundingClientRect()` first.

`still.spec.ts` lets in one answer after the other and looks after each whether something has moved. What is there at the
moment of a press is hit in any case, wherever it is when the finger goes up: `ui/keep-presses.ts` sees to that.

Fields that go into the project without a button take their value from `useTyped`. It stores what was typed when the field
is left, and also when somebody goes back, closes the page or takes up another app in the middle of it.

## Add a text

Texts are in `src/i18n/en/<place>.json`. Add it there and use it; a missing or unused key fails the tests and `tsc`.

    t('words.title')
    t('common.words', { count: 3 })                             "3 words"
    tx('words.seenIn', { word: <UserText>{word}</UserText> })   the same with elements inside
    tx('home.readMore', { link: (children) => <a href="...">{children}</a> })   for "Read <link>how it works</link>."

- Plural forms are an object with the categories of the language: `{ "one": "...", "other": "..." }`, chosen by `count`.
- Numbers in values are written the way the language writes them. For shares use `formatPercent`.
- Never put a sentence together from pieces. Other languages have another order.
- The user's own words go through `<UserText>` (or `translate={false}`, `lang` and `dir`), so that they are read out, set
  and drawn in their own language and no translation tool touches them.
- Words of the interface: sentence case, no exclamation marks, "not in the list" and never "wrong". See DESIGN.md.

### Add a language to the interface

Copy `en/` to a folder named after the language code, translate the values, and add a line to `i18n/languages.ts` with
the name in the language itself and its direction. Leave `draft: true` until a native speaker has read it all in the app.
While texts are missing, the language menu says how much is translated: "Français (18% translated)". The build counts it.
Missing files or keys show in English. The tests compare placeholders and plural categories with the language's own rules.

## Add a component

One file in `src/ui/` with its `.css` next to it, an export in `ui/index.ts`, and all its states in `screens/kit/Kit.tsx`.

- Component styles go into `@layer ui { ... }`, styles of one screen into `@layer screens { ... }`. Screens win over
  components without tricks.
- Colours, sizes and durations only from `tokens.css`. That is what makes dark mode and forced colours work.
- Only logical properties: `margin-inline-start`, never `margin-left`. For the few things that have no logical form there
  is `[dir='rtl'] .thing`.
- What can be pressed is at least `var(--target)` high, 44 px. Results may push it down at any time: `ui/keep-presses.ts`
  sees to it that a press counts for the button on which it began.
- A field for words of the user's language gets `user`, or `{...AS_TYPED}` when it is no `<TextField>`. Otherwise phones
  and browsers correct the words into another language. Any other field that is no `<TextField>` needs `autocomplete="off"`:
  Firefox and Chrome lay a list of what was typed there on other days over the buttons below, and keep it when the project
  is gone. The one exception is the name of the person who is typing.
- Colour never says something alone. In forced colours backgrounds and shadows vanish: look at it once with
  "Emulate CSS media feature forced-colors" in the browser's tools.
- No inline `<style>` or `style="..."` in HTML: the content policy refuses it. Preact's `style={{ }}` is fine.

Messages: `<Notice>` stays as long as it is true, `toast()` passes and can offer an action, `announce()` is only read out.
Lists of more than a few hundred rows go into `<LongList>`.

## Tests

`public/licences.txt` holds the notices of everything the app contains. Run `node scripts/build-licences.ts` after changing a
package; a test compares.

`public/fonts/FirstLetters-*.woff2` are a part of Andika. After changing Andika, or when a new translation of the interface
needs other letters from the first moment, make them again with `scripts/build-first-letters.py`. It says how, and it stops
when `styles/tokens.css` does not name all letters of Andika: nobody would ever see the others. The page waits for the first
letters, and a project for the others that its texts need, but never longer than half a second (`typeface.ts`).

Unit tests run in Node, without a page: state, worker, texts, addresses, language search, service worker. Give the store a
`memoryStorage()` and the worker client a fake worker, as `test/store.test.ts` and `test/worker.test.ts` do.

With fast-check 5, `fc.assert` always returns a promise. Without `await` a failing property does not fail its test.

Everything that needs a page is in `e2e/`. Its `test` from `support.ts` also fails when the page logs an error, which
includes everything the content policy refuses. A new screen belongs into four lists there: widths (`front.spec.ts`),
accessibility (`accessibility.spec.ts`), untranslated texts (`language.spec.ts`) and what comes late (`still.spec.ts`).

The same tests run in Chromium, Firefox and WebKit, which Safari is made from. For every change GitHub does so on Linux, and
in WebKit on a Mac when somebody starts "On a Mac" under **Actions**. So:

- Whatever looks at a whole page once, at its width or its texts, begins with `isComplete()`. Without it, it may see only
  "Loading…", and pass.
- Write shortcuts with `ControlOrMeta`. `nextStop()` is the key that goes to the next button. On a Mac that is not Tab alone.
- To load the page again after a change, use `reloadWhenSaved()`. A person would be asked whether to leave while the change
  is being stored. A test just leaves.
- To try something without a connection, start a website of its own with `serve()` and close it. WebKit cannot load a page
  again when Playwright tells it to be offline.
- To hold back or refuse a file with `page.route()`, set `serviceWorkers: 'block'`. Otherwise it comes from the service
  worker, and the test never sees the request.
- Copy and paste with the keys, as `clipboard.spec.ts` does. Only Chromium lets a test read and write the clipboard itself.
- To see what happens when the worker is busy, use `holdable()` and `whileBusy()`: another project may be open before it
  answers.
- Only Chromium can play an input method.
- Give undo only one step to take back in a text field. For WebKit on a Mac, all that a test does there is one step. The
  system tells steps apart by real clicks and keys, and those of Playwright go past it.

`E2E_SLOW=500 npm run e2e` makes every answer of the worker half a second late, and whatever the page puts off (timers, and
drawing) comes after a tenth of a second at the earliest. What fails only then would fail for somebody with an old computer,
or now and then on GitHub. Look for the reason, and do not just wait longer.

If `npm run e2e` finds something on port 4317, it tests that instead of building. Stop old preview servers first, or use
another port, which also gets a build of its own: `E2E_PORT=4400 npm run e2e`.

## Offline and new versions

The build lists every file with its content hash in `sw.js`. The service worker stores all of them on the first visit.
Later it fetches only files whose hash changed, keeps the old version complete until then, and asks before it switches.
Nothing has to be done when files are added. `npm run dev` runs without it.

## Settings

`VITE_SOURCE_URL` at build time, for example `https://github.com/you/spellseed`, adds the links to the source code and the
file format in the footer, and the ways to the command line and to translating on the first page. Without it they are
left out.

## Old browsers

The app promises to work in Firefox 125, Chrome and Edge 109, and Safari 16.4, or anything newer. Version 109 is the last
Chrome for Windows 7 and 8. Firefox sets its limit with `Intl.Segmenter`.

- `npm run typecheck` refuses functions of JavaScript that came later. For CSS and everything else in a browser, look the
  version up on [MDN](https://developer.mozilla.org) first.
- GitHub runs all tests in Chromium 109, too, with `E2E_SLOW=500`. `E2E_PROGRAM=/path/to/chrome npm run e2e` does the same
  on your computer.
- In Firefox 125, and in a WebKit for Linux from shortly before Safari 16.4, the tests ran once, in December 2026. A few of
  them could not be judged, because the test tools of that time cannot do what they need.
