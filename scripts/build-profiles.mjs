/**
 * Builds packages/core/src/data/profiles.ts: small letter profiles of widely used languages, with
 * which Spellseed notices a passage in another language inside someone's text.
 *
 *     node scripts/build-profiles.mjs            (Node 22.18 or newer; needs the internet)
 *
 * Behind a proxy, set NODE_USE_ENV_PROXY=1. The result depends only on the downloaded texts, so a
 * second run changes nothing unless the source has changed.
 */
import { writeFile } from 'node:fs/promises';
import { PROFILE_SIZE, countTrigrams, makeProfile } from '../packages/core/src/text/trigrams.ts';

const SOURCE = 'https://raw.githubusercontent.com/unicode-org/udhr/main/data/udhr/';
const TARGET = new URL('../packages/core/src/data/profiles.ts', import.meta.url);

/**
 * Languages that are likely to turn up as a guest in a text in some other language: BCP 47 tag in its
 * canonical form (fil, not tl), then the name of the file. Languages that are alone in using their script (Thai, Korean, …) need no
 * profile; see packages/core/src/text/foreign.ts.
 */
const LANGUAGES = {
  am: 'amh', ar: 'arb', az: 'azj_latn', bg: 'bul', bn: 'ben', cs: 'ces', da: 'dan', de: 'deu_1996',
  el: 'ell_monotonic', en: 'eng', es: 'spa', fa: 'pes_1', fi: 'fin', fil: 'tgl', fr: 'fra', ha: 'hau_NG',
  he: 'heb', hi: 'hin', hr: 'hrv', hu: 'hun', hy: 'hye', id: 'ind', it: 'ita', ka: 'kat', kk: 'kaz',
  mr: 'mar', nb: 'nob', ne: 'nep', nl: 'nld', pl: 'pol', pt: 'por_BR', ro: 'ron_2006', ru: 'rus',
  sr: 'srp_cyrl', sv: 'swe', sw: 'swh', ta: 'tam', te: 'tel', tr: 'tur', uk: 'ukr', ur: 'urd',
  uz: 'uzn_latn', vi: 'vie',
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** The text of every title and paragraph of one declaration. */
export function declarationText(xml) {
  return Array.from(xml.matchAll(/<(title|para)\b[^>]*>([^]*?)<\/\1>/g), ([, , text]) =>
    text
      .replace(/<[^>]*>/g, ' ')
      .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, digits) => String.fromCodePoint(parseInt(digits, hex ? 16 : 10)))
      .replace(/&(\w+);/g, (whole, name) => ENTITIES[name] ?? whole),
  );
}

async function download(name) {
  const response = await fetch(`${SOURCE}udhr_${name}.xml`);
  if (!response.ok) throw new Error(`udhr_${name}.xml: ${response.status} ${response.statusText}`);
  return response.text();
}

const lines = [];
for (const [tag, name] of Object.entries(LANGUAGES)) {
  const paragraphs = declarationText(await download(name));
  const letters = paragraphs.join('').match(/\p{L}/gu)?.length ?? 0;
  if (letters < 3000) throw new Error(`udhr_${name}.xml holds only ${letters} letters. Has its layout changed?`);
  lines.push(`  ${tag}: ${JSON.stringify(makeProfile(countTrigrams(paragraphs)))},`);
}

await writeFile(
  TARGET,
  `/**
 * Made by scripts/build-profiles.mjs. Do not edit by hand.
 *
 * For each language, the ${PROFILE_SIZE} most frequent runs of three characters in its translation of the
 * Universal Declaration of Human Rights, most frequent first, written one after the other. A space
 * stands for the start or end of a word.
 *
 * Source: the "UDHR in Unicode" project, https://github.com/unicode-org/udhr, which publishes the
 * translations collected by the Office of the United Nations High Commissioner for Human Rights.
 * No sentence of the texts is contained here, only these counts.
 */
export const PROFILES: Readonly<Record<string, string>> = {
${lines.join('\n')}
};
`,
);
console.log(`${lines.length} profiles written to ${TARGET.pathname}`);
