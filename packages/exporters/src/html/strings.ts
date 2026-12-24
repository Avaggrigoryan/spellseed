/**
 * All interface text of the one-page checker. {words in braces} are filled in and have to stay.
 * Numbers stand after a colon, because "3 words" needs grammar that differs between languages.
 */
export const ENGLISH = {
  textLabel: 'Write or paste your text here',
  hint: 'Words that are not in the list get a red line. Choose one to see words like it.',
  notSaved: 'Nothing you write leaves this page, and nothing is saved. Copy your text before you close it.',
  checking: 'Checking',
  unlisted: 'Words not in the list: {count}',
  allListed: 'Every word is in the list',
  more: 'More words: {count}',
  similar: 'Similar words in the list',
  noSimilar: 'No similar word is in the list.',
  leave: 'Stop underlining this word',
  close: 'Close',
  copy: 'Copy text',
  copied: 'Copied',
  print: 'Print',
  draft: 'Draft',
  draftNotice: 'This dictionary is not finished. It will underline many words that are written correctly.',
  notWrong: 'An underlined word is not a wrong word. It is a word that is not in the list yet.',
  quality: 'How good it is',
  known: 'Words it knows in text it has never seen: about {count} of 100',
  alarms: 'Correct words it underlines on a page of 250 words: about {count}',
  typos: 'One-letter typing mistakes it notices: about {count} of 100',
  measuredOn: 'Measured on this many words of text: {count}',
  notMeasured: 'There was not enough text to measure how well this dictionary works.',
  about: 'About this dictionary',
  madeBy: 'Made by',
  version: 'Version',
  accepts: 'Words it accepts',
  licence: 'Licence',
  noLicence: 'The makers have not chosen a licence yet. Ask them before you pass this page on.',
  sources: 'Texts it learned from',
  privacyOfSources: 'Only single words were taken from these texts.',
  madeWith: 'Made with Spellseed, a free tool that lets speakers of any language grow a spell checker from their own text.',
  needsScript: 'This page needs JavaScript to check your text. Everything runs on your own device.',
};

export type HtmlCheckerStrings = typeof ENGLISH;
