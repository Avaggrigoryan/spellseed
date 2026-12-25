/** Work of others that the app consists of. The full notices are in public/licences.txt, made by scripts/build-licences.ts. */
export const PARTS = [
  { key: 'andika', name: 'Andika', by: 'SIL International', licence: 'SIL Open Font License 1.1', url: 'https://software.sil.org/andika/' },
  { key: 'hunspell', name: 'Hunspell', by: 'Németh László, Kevin B. Hendricks', licence: 'Mozilla Public License 1.1', url: 'https://github.com/hunspell/hunspell' },
  { key: 'wasm', name: 'hunspell-wasm', by: 'Rotem Dan', licence: 'Mozilla Public License 1.1', url: 'https://github.com/rotemdan/hunspell-wasm' },
  { key: 'preact', name: 'Preact', by: 'Jason Miller', licence: 'MIT License', url: 'https://preactjs.com' },
  { key: 'signals', name: 'Preact Signals', by: 'Preact Team', licence: 'MIT License', url: 'https://github.com/preactjs/signals' },
  { key: 'fflate', name: 'fflate', by: 'Arjun Barrett', licence: 'MIT License', url: 'https://github.com/101arrowz/fflate' },
] as const;

/** Programs that did parts of this before. Nothing of their code is in here. */
export const EARLIER = [
  { key: 'munch', name: 'munch, affixcompress', url: 'https://github.com/hunspell/hunspell/tree/master/src/tools' },
  { key: 'spellit', name: 'SpellIt', url: 'https://github.com/Hun-Spell-It/SpellIt' },
  { key: 'builder', name: 'hunspell-builder', url: 'https://github.com/essential-data/hunspell-builder' },
  { key: 'wordxtr', name: 'wordxtr', url: 'https://github.com/pnemade/wordxtr' },
  { key: 'lexedit', name: 'Lexedit', url: 'https://github.com/joemaza/Lexedit' },
  { key: 'hunlinter', name: 'HunLinter', url: 'https://github.com/mtrevisan/HunLinter' },
  { key: 'xml', name: 'HunspellXML', url: 'https://github.com/TrnsltLife/HunspellXML' },
  { key: 'oxttools', name: 'oxttools', url: 'https://github.com/silnrsi/oxttools' },
  { key: 'linguistica', name: 'Linguistica', url: 'https://linguistica-uchicago.github.io/lxa5/' },
  { key: 'giella', name: 'GiellaLT, Divvun', url: 'https://giellalt.github.io' },
  { key: 'keyman', name: 'Keyman', url: 'https://keyman.com' },
] as const;
