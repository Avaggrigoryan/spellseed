/**
 * Prints the text for the page of a release: what CHANGELOG.md says about this version, and how to check a download.
 *
 *     node scripts/release-notes.mjs
 */
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json'));
const { GITHUB_SERVER_URL = 'https://github.com', GITHUB_REPOSITORY = 'OWNER/REPOSITORY' } = process.env;

const part = read('CHANGELOG.md').split(/^## /m).find((text) => text.startsWith(`${version}\n`));
if (part === undefined) throw new Error(`CHANGELOG.md has no part "## ${version}"`);
// Links into the repository would lead nowhere from the page of a release.
const changes = part.slice(version.length).trim()
  .replace(/\]\((?!https?:|#)([^)]+)\)/g, `](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/blob/v${version}/$1)`);

console.log(`${changes}

## Which file

| Your computer | File |
| --- | --- |
| Windows | \`spellseed-${version}-windows-x64.zip\` |
| Windows with an ARM processor | \`spellseed-${version}-windows-arm64.zip\` |
| Linux | \`spellseed-${version}-linux-x64.tar.gz\` |
| Linux with an ARM processor, such as a Raspberry Pi with a 64-bit system | \`spellseed-${version}-linux-arm64.tar.gz\` |

Unpack it and read \`README.txt\`. Windows may say that it does not know the program, because it is not signed.

<details><summary>Is it the real file?</summary>

\`SHA256SUMS.txt\` has a checksum for each file: \`sha256sum --check --ignore-missing SHA256SUMS.txt\` on Linux, \`Get-FileHash <file>\` on Windows. With the [GitHub program](https://cli.github.com), you can also see from which source code a file was made:

    gh attestation verify <file> --repo ${GITHUB_REPOSITORY}

</details>`);
