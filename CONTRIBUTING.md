# Contributing

Thank you for being here. The most useful things need no programming.

## Without programming

- **Use Spellseed for your language and tell us how it went.** No real project has been reported yet, so every report
  counts, also "I gave up here, because". There is a form for it under [issues](../../issues).
- **Translate the app**, or read a translation as a native speaker. See [Translating](docs/TRANSLATING.md).
- **Correct what we say about languages.** If a sentence in the app or the guide is wrong for yours, tell us.

You may write in any language. Please do not post texts, names or project files that are not yours to share. See also
[how we treat each other](CODE_OF_CONDUCT.md). Report security problems [in private](SECURITY.md).

## With programming

You need Node.js 22 or newer. In the folder of the repository:

```
npm ci
npm run dev
```

The second command shows the app at http://localhost:5173 and reloads it while you type.

| Command | What it does |
| --- | --- |
| `npm run typecheck` | checks the types |
| `npm run test:unit` | the quick tests |
| `npm test` | all tests but those of the app in the browser. What needs Chromium or LibreOffice is left out when they are not installed |
| `npm run e2e` | builds the app and tests it in a real browser. Once before: `npx playwright install chromium` |
| `npm run build` | the finished app in `apps/web/dist` and the program in `apps/cli/dist` |
| `npm run bench -- --quick` | grows three dictionaries from real texts and compares them with the published numbers. Downloads the texts the first time |
| `node scripts/screenshots.mjs` | makes the pictures in `docs/images` again |
| `node scripts/build-binaries.mjs` | the programs for Linux and Windows. Needs [Bun](https://bun.com/docs/installation) |

### Where things are

[Architecture](docs/ARCHITECTURE.md) is the map, with the rules every part keeps. After that:
[the web app](docs/WEB.md), [design and wording](docs/DESIGN.md), [the command line](docs/CLI.md),
[the project format](spec/project-format.md), [the benchmark](bench/README.md).

### What we look at in a change

- **Nothing leaves the device**, and the same input gives the same files, byte for byte.
- **A test comes with it** that fails without the change.
- **Words in the interface are plain**, and stand in `apps/web/src/i18n/en/`. A word is "not in the list" and never
  "wrong".
- **No new package without a good reason.** This is meant to work in ten years, and every package is one more thing that
  can disappear. If you need one, say why, and run `node scripts/build-licences.ts`.
- **Numbers are honest.** If a change moves the benchmark, run `npm run bench` and commit what it writes, better or
  worse.
- **The format stays readable.** A change to the project format has to be in [its description](spec/project-format.md),
  and old projects must still open.

For anything larger, open an issue first, so that you do not work for nothing.

### Rights

Your contribution comes under the [Apache License 2.0](LICENSE), like the rest. There is nothing to sign. Do not copy
code or word lists whose licence does not allow it, and say where things are from.

## Making a release

For maintainers. The steps are in [docs/RELEASING.md](docs/RELEASING.md), and [docs/DEPLOY.md](docs/DEPLOY.md) is about the web app. What a program cannot do for you:

1. Raise the version in every `package.json`, in `CITATION.cff`, and in the commands of the README.
2. Write down in `CHANGELOG.md` what changes for the people who use it.
3. If the app looks different, make the pictures again and look at each of them.
4. Say in the notes which programs nobody has started on a real computer yet.
5. Run `npm run check`. It finds version numbers that do not agree.
