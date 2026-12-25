import { compareWords, inHundred, isDraft, reportToJson, type LanguageSettings } from '@spellseed/core';
import { deflateSync } from 'fflate';
import { dictionaryTitle, fileName, languageName, oneLine } from '../common.ts';
import { licenceOf, licenceText } from '../licences.ts';
import type { PackageFile, PackageInput } from '../types.ts';
import { FFLATE_LICENCE, SCRIPT, SCRIPT_HASH, STYLE, STYLE_HASH } from './runtime.generated.ts';
import type { PageSetup } from './runtime.ts';
import { ENGLISH, type HtmlCheckerStrings } from './strings.ts';

export interface HtmlCheckerOptions {
  /** Interface text. What is missing stays English. */
  strings?: Partial<HtmlCheckerStrings>;
  /** The language of `strings`, when it is not the language of the project. */
  stringsLanguage?: Pick<LanguageSettings, 'tag' | 'direction'>;
}

/** Safe in text and in quoted attributes. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`).replaceAll('\0', '');
}

/** JSON inside <script>, where nothing is unescaped and "</script" would end the element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  // In pieces, because a call cannot take a million arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function link(url: string, text: string): string {
  return /^https?:\/\//i.test(url) ? `<a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(text)}</a>` : escapeHtml(text);
}

/** One page with everything in it, for people who have neither LibreOffice nor Firefox, or no internet. */
export function toHtmlChecker(input: PackageInput, options: HtmlCheckerOptions = {}): PackageFile {
  const { project, compiled, report, date } = input;
  const { language, info, sources } = project;
  const strings = { ...ENGLISH, ...options.strings };
  const interfaceLanguage = options.strings === undefined ? { tag: 'en', direction: 'ltr' } : (options.stringsLanguage ?? language);
  const numbers = new Intl.NumberFormat(interfaceLanguage.tag);
  const text = (key: keyof HtmlCheckerStrings, count?: number): string =>
    escapeHtml(count === undefined ? strings[key] : strings[key].replace('{count}', () => numbers.format(count)));
  /** Words of the project's people: their language is not known, so the direction follows the letters. */
  const theirs = (value: string): string => `<bdi>${escapeHtml(oneLine(value))}</bdi>`;

  const measured = report !== null && report.grade !== 'not-enough-text';
  const quality = measured
    ? [
      text('known', inHundred(report.running.value)),
      text('alarms', Math.round(report.falseAlarmsPerPage)),
      // Exactly 0 means that there was no word to try a mistake in.
      ...(report.typosCaught === 0 ? [] : [text('typos', inHundred(report.typosCaught))]),
      text('measuredOn', report.textWords),
    ]
    : [text('notMeasured')];

  const licence = licenceOf(info.licence);
  const facts: [string, string][] = [
    ...info.authors.map(oneLine).filter(Boolean).length > 0 ? [[text('madeBy'), info.authors.map(theirs).join(', ')] as [string, string]] : [],
    [text('version'), `${escapeHtml(oneLine(info.version))}, ${escapeHtml(oneLine(date))}`],
    [text('accepts'), numbers.format(compiled.stats.accepts)],
    [text('licence'), licence.name === '' ? text('noLicence') : link(licence.url ?? '', licence.name)],
  ];
  const homepage = info.homepage?.trim() ?? '';

  const sourceItems = sources.map((source) => {
    const details = [source.author, source.licence, source.permission].filter((value) => value?.trim()).map((value) => theirs(value!));
    return `<li>${theirs(source.title)}${details.length > 0 ? ` <span class="quiet">${details.join(', ')}</span>` : ''}</li>`;
  });

  // A project that was just made and the same one read from a file have their settings in different orders.
  const settings = Object.fromEntries(Object.entries(language).sort(([a], [b]) => compareWords(a, b))) as unknown as LanguageSettings;
  const setup: PageSetup = { language: settings, strings };
  const words = base64(deflateSync(new TextEncoder().encode(`${compiled.aff}\0${compiled.dic}`), { level: 9 }));
  const ours = `lang="${escapeHtml(interfaceLanguage.tag)}" dir="${interfaceLanguage.direction === 'rtl' ? 'rtl' : 'ltr'}"`;
  const user = `lang="${escapeHtml(language.tag)}" dir="${language.direction === 'rtl' ? 'rtl' : 'ltr'}"`;
  const notice = [FFLATE_LICENCE, licenceText(info.licence, info.authors.map(oneLine).join(', '), date.slice(0, 4))].filter(Boolean).join('\n\n');

  const html = `<!doctype html>
<html ${ours}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${SCRIPT_HASH}'; style-src '${STYLE_HASH}'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Spellseed">
<title>${escapeHtml(languageName(project))}${isDraft(report) ? ` (${text('draft')})` : ''}</title>
<style>${STYLE}</style>
</head>
<body>
<header><div class="name"><div class="wide">
<h1><bdi ${user}>${escapeHtml(oneLine(language.name))}</bdi></h1>
<p>${theirs(dictionaryTitle(project))}</p>
</div></div>
${isDraft(report) ? `<div class="draft"><p class="wide"><strong>${text('draft')}</strong> ${text('draftNotice')}</p></div>\n` : ''}</header>
<main class="wide">
<noscript><p><strong>${text('needsScript')}</strong></p></noscript>
<label for="text">${text('textLabel')}</label>
<div class="sheet" ${user}>
<div class="paper">
<div id="copy-of-text" aria-hidden="true"></div>
<textarea id="text" rows="1" spellcheck="false" autocomplete="off" autocorrect="off" aria-describedby="hint"></textarea>
</div>
<div id="popover" role="dialog" aria-labelledby="popover-word" hidden>
<p id="popover-word"></p>
<p id="suggestions-title" ${ours}></p>
<ul id="suggestions"></ul>
<div class="other" ${ours}><button type="button" id="leave">${text('leave')}</button><button type="button" id="close">${text('close')}</button></div>
</div>
</div>
<div class="tools">
<p id="status"></p>
<button type="button" id="copy">${text('copy')}</button>
<button type="button" id="print">${text('print')}</button>
</div>
<p id="announcement" class="spoken" role="status"></p>
<ul id="unlisted"></ul>
<p id="hint" class="spoken">${text('hint')}</p>
<p class="quiet">${text('notWrong')}</p>
<p class="quiet">${text('notSaved')}</p>
</main>
<footer><div class="wide">
<section>
<h2>${text('quality')}</h2>
<ul class="lines">${quality.map((line) => `<li>${line}</li>`).join('')}</ul>
</section>
<section>
<h2>${text('about')}</h2>
${info.description.trim() === '' ? '' : `<p>${theirs(info.description)}</p>\n`}<dl>${facts.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('')}</dl>
${homepage === '' ? '' : `<p>${link(homepage, homepage)}</p>\n`}</section>
${sourceItems.length === 0 ? '' : `<section>
<h2>${text('sources')}</h2>
<ul class="lines">${sourceItems.join('')}</ul>
<p class="quiet">${text('privacyOfSources')}</p>
</section>
`}<p class="end quiet">${text('madeWith')}</p>
</div></footer>
<script type="application/json" id="setup">${scriptJson(setup)}</script>
${report === null ? '' : `<script type="application/json" id="report">${scriptJson(JSON.parse(reportToJson(report)))}</script>\n`}<script type="text/plain" id="words">${words}</script>
<pre id="licences" hidden>${escapeHtml(notice)}</pre>
<script>${SCRIPT}</script>
</body>
</html>
`;
  return { name: fileName(input, '.html', 'checker'), mime: 'text/html;charset=utf-8', bytes: new TextEncoder().encode(html) };
}
