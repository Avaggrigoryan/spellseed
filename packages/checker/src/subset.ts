/** Directives that change which words are accepted, or how suggestions are written, and that this checker does not know. */
const UNSUPPORTED = new Set([
  'AF', 'AM', 'CHECKCOMPOUNDCASE', 'CHECKCOMPOUNDDUP', 'CHECKCOMPOUNDPATTERN', 'CHECKCOMPOUNDREP', 'CHECKCOMPOUNDTRIPLE',
  'CHECKSHARPS', 'CIRCUMFIX', 'COMPLEXPREFIXES', 'COMPOUNDBEGIN', 'COMPOUNDEND', 'COMPOUNDFLAG', 'COMPOUNDFORBIDFLAG',
  'COMPOUNDLAST', 'COMPOUNDMIDDLE', 'COMPOUNDMIN', 'COMPOUNDMORESUFFIXES', 'COMPOUNDPERMITFLAG', 'COMPOUNDROOT',
  'COMPOUNDRULE', 'COMPOUNDSYLLABLE', 'COMPOUNDWORDMAX', 'FORBIDWARN', 'FORCEUCASE', 'KEEPCASE', 'LEMMA_PRESENT',
  'NEEDAFFIX', 'OCONV', 'ONLYINCOMPOUND', 'PSEUDOROOT', 'SIMPLIFIEDTRIPLE', 'SYLLABLENUM', 'WARN',
]);

/**
 * What in this affix file goes beyond the subset that Spellseed writes, in order of appearance and without repeats.
 * Empty means that `createChecker` and Hunspell accept the same words.
 */
export function unsupportedDirectives(aff: string): string[] {
  const found = new Set<string>();
  let encoding = '';
  let flags = '';
  const seen = new Set<string>();
  for (const line of aff.replace(/^\ufeff/, '').split(/\r?\n/)) {
    const [name = '', a = '', b = '', c = '', condition = '.'] = line.split(/[ \t]+/);
    if (UNSUPPORTED.has(name)) found.add(name);
    else if (name === 'SET') encoding = a;
    else if (name === 'FLAG') flags = a;
    else if (name === 'LANG' && /^hu(_HU)?$/.test(a)) found.add(`LANG ${a}`);
    else if (name === 'ICONV' && /^_|_$/.test(a)) found.add('ICONV with word boundaries');
    else if (name === 'SFX' || name === 'PFX') {
      if (!flags) flags = 'by single letters';
      const table = name + a;
      if (seen.has(table)) {
        if (c.includes('/')) found.add(`${name} with further endings`);
        if (condition !== '.' && condition !== b) found.add(`${name} with conditions`);
      }
      seen.add(table);
    }
  }
  if (!/^utf-?8$/i.test(encoding)) found.add(`SET ${encoding || 'missing'}`);
  if (flags && flags !== 'num') found.add(`FLAG ${flags}`);
  return [...found];
}
