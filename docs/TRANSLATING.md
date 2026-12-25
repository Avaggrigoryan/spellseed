# Translating the app

The app is easier for everybody when it speaks a language they know well. That can be your own language, or the bigger
one that people around you share. Every language is welcome.

You do not need to know programming. You need a text editor, and care with a few signs.

## How much it is

There are about 1,300 texts, from single words to short paragraphs, together about 11,000 words. **You do not have to do
all of them.** Whatever is missing shows in English. Begin with the files that people see most:

| File | Where it shows |
| --- | --- |
| `common.json`, `shell.json` | everywhere: buttons, menu, messages |
| `front.json`, `new.json` | the first page, and beginning a project |
| `texts.json`, `words.json`, `endings.json` | the places where most of the work happens |
| `try.json`, `home.json`, `letters.json`, `page.json` | the other places |
| `differences.json`, `repair.json`, `about.json`, `errors.json` | what fewer people see |

In `home.json`, the texts that begin with `page_` stand in the one-page checker that people send to each other.

## How it works

1. The English texts are in [`apps/web/src/i18n/en`](../apps/web/src/i18n/en). Copy the `.json` files into a new folder
   beside it, named after the code of your language, such as `sw` for Swahili.
2. In each line, translate what stands **after** the colon. Leave the name in front of it as it is:

   ```json
   "undo": "Undo",
   "undo": "Tendua",
   ```

3. Add your language to the list in [`languages.ts`](../apps/web/src/i18n/languages.ts), with its own name for itself,
   `ltr` (from left to right) or `rtl` (from right to left), and `draft: true`.
4. Send the files as a change to this repository. If you do not know how, open an [issue](../../../issues) and attach
   them there.

## The signs to be careful with

- **`{count}`, `{word}` and others in curly brackets** are filled in by the app. Keep them exactly as they are, and put
  them where your language needs them.
- **`<link>…</link>` and others in pointed brackets** go around words that can be clicked or look different. Keep both
  halves, and translate what is between them.
- **Quotation marks** `"` stand around every text. Inside a text use those of your language, such as “ ” or « ».
- **Forms for numbers.** Some texts have one version for each kind of number. English has two:

  ```json
  "words": { "one": "{count} word", "other": "{count} words" }
  ```

  Your language may have more or fewer: `zero`, `one`, `two`, `few`, `many`, `other`. Arabic has all six. If you are not
  sure which ones it has, write `other` and ask.

## How it should sound

- Plain and friendly, as if you explained it to a neighbour. No jargon and no exclamation marks.
- Never call a word "wrong". It is "not in the list".
- Translate what is meant and not word by word. If an English sentence cannot be said well in your language, tell us.
  Often the English one is the problem.
- If your language has no word for something, such as "extension" or "browser", take what people really say.
- Say "you" the way your language says it to a grown-up you respect.
- The same thing should have the same name everywhere. Keep a short list while you work.
- Names stay: Spellseed, LibreOffice, Firefox, Hunspell, Keyman. For the menus of LibreOffice and Firefox, look up what
  they are called in your language, if those programs have it.

## Look at it in the app

With Node.js 22 or newer, in the folder of the repository:

```
npm ci
npm run dev
```

Open http://localhost:5173 and choose your language at the top. Long words show best in a narrow window. The address
http://localhost:5173/#/kit shows all buttons and messages on one page, and its language menu has "Pseudo", which marks
every text that can be translated.

This finds forgotten brackets and missing forms:

```
npx vitest run apps/web/test/i18n.test.ts
```

## When it is no longer a draft

As long as texts are missing, the language menu says how much is there, such as "Kiswahili (40% translated)". It counts
by itself. Once all are there, `draft: true` puts "draft translation" in its place. That stays until **a native speaker has read everything in
the app itself**, not only in the files. Say so in the change that removes it. A translation made by a machine is always
a draft, and please say when that is how it began.

Spanish, French, Portuguese, Russian, Armenian and Arabic are such drafts now.

When English texts change later, a translation shows the old meaning until somebody notices. If you would like to be
asked, say so in the issue about your language.
