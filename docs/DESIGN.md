# Design

**The line that sums it up: "Your language is not a spelling mistake."**

Someone who writes in an under-served language sees red squiggles under every word of their own tongue. The whole product is about making those squiggles go away, honestly, one word at a time. That is the picture, the motion and the reward. Nothing else decorates.

## The look
An exercise book: white paper, blue ballpoint, the teacher's red pen.

- **Colour.** Paper white `#ffffff`. Ballpoint blue is the ink: all text and lines, `#17257a` for reading, `#2438c9` for actions. Red pen `#e0332b` belongs to squiggles and to nothing else (errors in forms use words and an icon, not only red). One soft marker yellow `#ffe45c` shows where you are and what just changed. Full-width fields of solid ballpoint blue with white text carry the big statements. Night: ink-blue paper `#0d1338`, pale ink `#e8ebff`, action `#9fb0ff`, squiggle `#ff7a70`, marker as a dim gold behind light text. Flat colours only, no gradients, no glass, no shadows beyond one thin hard edge under things that can be picked up.
- **Type.** Andika throughout, bundled at `/fonts/`. SIL made it so that new readers can tell every letter apart, and it covers nearly every Latin and Cyrillic orthography: it is the typeface of literacy primers. Regular and Bold only. After it, `"Noto Sans", system-ui, sans-serif`, so other scripts fall through to the system. Big things are very big (hero `clamp(2.5rem, 7vw, 5.5rem)`, line-height 1.05), reading text 17px or more, nothing under 14px. The user's own words are always set larger than our interface words.
- **The squiggle.** One SVG wave, drawn as a repeating background so it wraps with text (not `text-decoration: wavy`, which looks different everywhere). When a word becomes known its squiggle straightens and fades over 400 ms. Under `prefers-reduced-motion` it just disappears.
- **Shape.** Square corners like paper; 2px ink outlines for controls. No cards inside cards, no icon grids, no emoji, no eyebrow labels in capitals, no numbered 01/02/03 decoration. Rule lines come from the exercise book: faint horizontal rules and one margin line behind long word lists.

## Front page
1. First screen: the sentence, very large; under it a paragraph of Article 1 of the Universal Declaration of Human Rights, in one of about ten languages, every word underlined in red. The squiggles let go word by word. A row of language names lets the visitor switch. Caption: how this looks in a word processor that has no dictionary for the language. Two actions: **Start with my language** and **Try it with an invented language** (goes straight into the ready example project).
2. What happens, told with real pieces of the interface and not with icons: put in text, check the odd words, teach a word, see how well it works, take it home.
3. A solid blue field with the honest numbers: in May 2021, 56 languages had a Hunspell dictionary, 110 one for Firefox and 635 one in Google's keyboard for phones (counted by SIL, published in 2022), against more than 7,000 living languages. The month is in the sentence, the source is linked beside it.
4. What it cannot do (languages written without spaces, long compound words, stems that change inside, no agreed spelling). What stays private (everything).
5. Other ways in: repair a dictionary you already have; the command line for Linux and Windows; help translate this app. Footer: licence, source code, format specification, credits.

## The workspace
Top bar: project name, saved state ("Saved on this device"), language of the interface, menu (save as file, open, merge a colleague's copy, dictionary details, close). Below it the five places, as a plain row of tabs that is also usable in any order: **Texts · Letters · Words · Endings · Try it · Take it home** (six; Letters is the cleaning step). On a phone it is a horizontally scrolling row that keeps the current one in view.

**The page.** On wide screens a sheet stays at the side in Texts, Letters, Words and Endings: a real passage from the user's own text, with squiggles under every word the dictionary does not know yet, and one line: "23 of 140 words still underlined". Every accepted word and every taught ending makes squiggles vanish there at once. A button shows another passage. On small screens it folds into one line above the content that can be opened.

- **Texts.** Drop zone and paste box; list of sources with word count, credit, licence, permission, "keep this text out of the shared project". Notes from `checkSources` are shown next to the source they concern, each with one action (leave these lines out) and undo.
- **Letters.** The alphabet as found, big glyphs with counts, in the order of the language when known. Unusual ones first, with the words they occur in and what to do: belongs to the language, was meant to be X, leave out. Settings for word-inner characters and marks to ignore, each explained with an example from the text.
- **Words.** One word at a time, large, with up to three sentences around it and the plain reason it is asked about. Yes / No / Later, and "should be…" with the likely right word already offered. Keys: `Y N L`, `E` to correct, `U` or Ctrl+Z to undo, arrows to move. Also a list view with search and multi-select. The automatic rule is a sentence with adjustable numbers: "Words seen at least 3 times with nothing odd about them are accepted without asking (1,204 words)", with a link that lists them. Under 100,000 words of text it also offers to accept words seen twice, with what that brings and what it costs, and the words to look at first. The word itself and its buttons are in view without scrolling, also on a small laptop and a phone, so no introduction and no reminder stands above them; a key pressed while the word is out of sight brings it back instead of answering. Progress is stated as effect: "the next 50 answers cover about 2 % of your text".
- **Endings.** "Write one word, and the forms it takes." Type *house*, then *houses*, *in-houses*. The parts light up as they are typed: what stays, what is added, what is taken off. Then a grid: rows are words from the text that behave alike, columns are the forms; forms that occur in the text are solid, guessed ones are outlined. Tap the wrong ones. When enough rows are right, the rest may be accepted together, with the number stated. Suggested endings sit in a closed drawer below, as questions.
- **Try it.** Two parts. A big text box with live squiggles and suggestions from real Hunspell. And the report: the grade in words, one large number, the "page of 250 words" drawn as lines with the expected number of red squiggles on it, the curve of what more text would bring, and what each number means in one sentence. With too little text it says so and gives no grade.
- **Take it home.** Dictionary details (title, authors, licence, version). Then one block per destination, LibreOffice, Firefox, a file to send to people who have neither, other programs, Keyman, each with a download button and the exact steps, tested wording. The Firefox block says plainly that Mozilla has to sign add-ons for normal Firefox. Drafts are allowed, and labelled as drafts.

**Repair a dictionary.** Open `.aff` + `.dic` (or an `.oxt`/`.xpi`), see lint results in plain words, paste fresh text, see the numbers, add or remove words, save. When the files do not say how their letters are stored, some of the words are shown and somebody who can read them says whether they are right. A dictionary that is opened as a project or added as a text is led here.

## Words we use
Plain and warm, never cute. Sentence case. Buttons say what happens ("Accept 143 words"). "Word list", "ending", "underlined", not "lexeme", "affix", "OOV". A word is "not in the list", never "wrong". Errors say what happened and what to do next. No exclamation marks.

## Hard requirements
- Works from 320px to wide screens; right-to-left both for the interface and for the user's language independently (logical CSS properties; `dir` and `lang` on every piece of user text).
- WCAG 2.2 AA; everything by keyboard; visible focus; 44px targets; status messages through a polite live region; colour never the only signal.
- Offline after the first load (service worker), installable, relative paths so it can live in any folder or on GitHub Pages. Strict Content-Security-Policy: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'`.
- Heavy work in a worker; the interface never freezes with 1 million words. Lists are windowed.
- Autosave to IndexedDB, and an explicit "save as file", because browsers may clear storage; the app says so once.
- All interface text in `src/i18n/en/*.json`, one file per place, plural rules through `Intl.PluralRules`. Missing keys fall back to English.
