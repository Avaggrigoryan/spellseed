import { describe, expect, it } from 'vitest';
import { unsupportedDirectives } from '../src/index.ts';

const ours = ['SET UTF-8', '# a comment', 'LANG tr_TR', 'FLAG num', 'TRY abc', "WORDCHARS '", 'IGNORE ՛', 'ICONV 1', "ICONV ’ '", 'BREAK 0',
  'NOSUGGEST 60001', 'FORBIDDENWORD 60002', 'SUBSTANDARD 60003', 'MAXNGRAMSUGS 3', 'MAXDIFF 4', 'MAP 1', 'MAP eé', 'REP 1', 'REP ^a$ b',
  'FULLSTRIP', 'PFX 1 N 1', 'PFX 1 0 a .', 'SFX 2 Y 2', 'SFX 2 e a e', 'SFX 2 0 b .'];

describe('unsupportedDirectives', () => {
  it('has nothing to say about the subset that Spellseed writes', () => {
    expect(unsupportedDirectives(ours.join('\n'))).toEqual([]);
    expect(unsupportedDirectives(`\ufeff${ours.join('\r\n')}\r\n`)).toEqual([]);
  });

  it.each([
    [['COMPOUNDFLAG X', 'COMPOUNDMIN 3', 'COMPOUNDFLAG X'], ['COMPOUNDFLAG', 'COMPOUNDMIN']],
    [['NEEDAFFIX 9', 'CIRCUMFIX 8', 'KEEPCASE 7', 'OCONV 1', "OCONV ' ’"], ['NEEDAFFIX', 'CIRCUMFIX', 'KEEPCASE', 'OCONV']],
    [['AF 1', 'AF 1,2'], ['AF']],
    [['ICONV 1', 'ICONV _a b'], ['ICONV with word boundaries']],
    [['LANG hu_HU'], ['LANG hu_HU']],
    [['SFX 5 Y 1', 'SFX 5 0 s/2 .'], ['SFX with further endings']],
    [['PFX 5 Y 1', 'PFX 5 0 un [^u]'], ['PFX with conditions']],
  ])('names what goes beyond it: %j', (lines, expected) => {
    expect(unsupportedDirectives([...ours, ...lines].join('\n'))).toEqual(expected);
  });

  it('wants UTF-8 and numbers for flags', () => {
    expect(unsupportedDirectives('SET ISO8859-2\nFLAG long\n')).toEqual(['SET ISO8859-2', 'FLAG long']);
    expect(unsupportedDirectives('SFX A Y 1\nSFX A 0 s .\n')).toEqual(['SET missing', 'FLAG by single letters']);
    expect(unsupportedDirectives('')).toEqual(['SET missing']);
  });
});
