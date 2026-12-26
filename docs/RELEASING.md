# Making a release

For maintainers. GitHub builds, tries and signs the files. People write the notes, look at the draft, and publish it.

## Once, at the beginning

In the settings of the repository on GitHub:

- **Rules > Rulesets**: only maintainers may create tags that begin with `v`. Protect `main`, and require the jobs of
  "Tests" before a change goes in.
- **Actions > General**: allow only actions that are named by their full commit, and leave the permissions of workflows at
  "Read repository contents".
- **Advanced Security**: switch on Dependabot alerts and private vulnerability reporting.

The main branch has to be called `main`. The workflows and some links in the app use that name.

Signed proofs of origin need a public repository, or a paid plan.

## Each time

1. Raise the version everywhere, here to 1.1.0:

       npm version 1.1.0 --workspaces --include-workspace-root --no-git-tag-version

   Then in `CITATION.cff` and in the file names in `README.md`.
2. Write in `CHANGELOG.md`, under `## 1.1.0`, what changes for the people who use it. This becomes the text of the release.
3. See that everything agrees, and commit:

       npm run check -- v1.1.0

4. Rehearse: **Actions > Release > Run workflow** on `main`. It builds and tries everything, and releases nothing.
   Start **On a Mac** in the same way.
5. Make the tag and push it:

       git tag -a v1.1.0 -m "Spellseed 1.1.0"
       git push origin v1.1.0

6. When the run is finished, there is a draft under **Releases**. Download a file, start it on a real computer, read the
   text, and press **Publish release**.
7. If you want it on npm, too: see below.

If something is wrong before step 6 is done, delete the draft and the tag, repair it, and tag again. After publishing, never
change a release. Make a new one with the next number.

## What the run does

| Job | What it shows |
| --- | --- |
| Tests | the same tests as for every change |
| build | makes the four programs and `SHA256SUMS.txt`, without any cache |
| Try ... | unpacks each program on its own system, Intel and ARM, and goes the whole way: example, endings, measuring, dictionary, app |
| Draft of the release | compares the checksums, signs from which commit the files were made, and makes the draft |

**"On a Mac"** is a workflow of its own, and nothing waits for it. It runs the unit tests there, and the tests of the app in
WebKit, which comes closest to Safari on a Mac. Often GitHub has no Mac free and gives up after 15 minutes: "The job was not
acquired by Runner". Then nothing is wrong. Open the run and press **Re-run failed jobs**.

Anybody can check a file afterwards: `gh attestation verify <file> --repo <owner>/<repository>`.

They can also build it again. The same commit, the same Bun and the same `VITE_SOURCE_URL` gave the same bytes in two
folders of one computer; two different computers have not been compared:

    VITE_SOURCE_URL=https://github.com/OWNER/REPOSITORY npm run build:programs

**Not signed for Windows.** The proof above says nothing to Windows, which warns about programs it does not know. A
certificate costs money every year.

**No program for the Mac.** `npm run build:programs -- macos-arm64` makes one, and "On a Mac" tries it. Once it has worked
for a while, add the target to `release.yml` and to `USUAL` in `scripts/build-binaries.mjs`. Macs block programs from the
internet that Apple has not checked, so people would need instructions, too.

## npm

**Actions > Publish on npm > Run workflow**, and choose the tag, not a branch, under "Use workflow from". The package is
built and tried in one job, and published by another in which no code from other packages runs.

Before the first time:

1. Under **Settings > Environments**, make one called `npm`, with yourself as required reviewer and with tags `v*` as the
   only ones allowed. Then nothing is published until somebody presses a button.
2. npm lets a workflow publish without a password only for a package that exists already. So the first version needs a token:
   make a granular one on npmjs.com, valid for a few days, and store it as secret `NPM_TOKEN` in the environment `npm`.
3. After the first version, on npmjs.com: **Settings of the package > Trusted publishing > GitHub Actions**, with this
   repository, the workflow `npm.yml` and the environment `npm`. Then delete the token in both places.

A version on npm can never be replaced.

## Everything the tests run, on your own computer

| Command | Needs |
| --- | --- |
| `npm run check` | |
| `npm run typecheck` | |
| `npm audit` | internet |
| `go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12` | [Go](https://go.dev), internet the first time |
| `npm run build` | |
| `npm run test:unit` | leaves out what needs Hunspell or git when they are missing |
| `npm run test:slow` | Chromium for Playwright, LibreOffice with `python3-uno`, `xvfb`. Leaves out what is missing |
| `npm run build:programs -- linux-x64` | Bun, in the version of `.bun-version` |
| `node scripts/try-program.mjs release/<file>` | works with the program for your system and with the npm package |
| `npm run e2e` | Chromium: `npx playwright install chromium` |
| `E2E_BROWSER=firefox npm run e2e` | Firefox: `npx playwright install firefox`. The same with `webkit`, which Safari is made from |
| `E2E_PROGRAM=/path/to/chrome npm run e2e` | an old Chrome or Chromium, down to version 109. GitHub does this with 109 |
| `E2E_SLOW=500 npm run e2e` | Chromium. Every calculation takes half a second longer, and what the page puts off comes after a tenth at the earliest, as on a slow computer. GitHub does this with version 109 |
| `npm run e2e:smoke` | Chromium. The part that also runs on Windows |
| `npm run build:site && npm run e2e:site` | Chromium. See [DEPLOY.md](DEPLOY.md) |

For the Firefox add-on:

    node apps/cli/dist/spellseed.js example /tmp/talori
    node apps/cli/dist/spellseed.js build /tmp/talori --out /tmp/files
    npx addons-linter@10.18.0 /tmp/files/*.xpi

## Looking after it

Dependabot proposes new versions once a month.

- **A package that is part of the app** (`preact`, `fflate`, `hunspell-wasm`): run `node scripts/build-licences.ts` and
  commit what it writes. A test fails until then.
- **Bun** is not proposed. Change `.bun-version`, then run `node scripts/gather-bun-licences.mjs` with that version and
  commit what it writes into `apps/cli/build/bun-licences`: the licence texts of everything inside of Bun. It stops when it
  finds none for a part. Then add the place of that text to the script.
- **Node.js** stands in `.nvmrc`. Version 22 gets repairs until April 2027. Move on before that.
- **The linters** stand with their versions in `ci.yml` and in this page.
- **Actions** are named by their commit, with the version behind it. `npm run check` refuses anything else.
