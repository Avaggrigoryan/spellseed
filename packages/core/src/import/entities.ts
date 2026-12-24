/** Accents by the ending HTML uses for them: "e" + "acute" is é, "s" + "caron" is š. */
const ACCENTS: Record<string, string> = {
  grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', macr: '\u0304', breve: '\u0306', dot: '\u0307',
  uml: '\u0308', ring: '\u030a', dblac: '\u030b', caron: '\u030c', cedil: '\u0327', ogon: '\u0328',
};
const ACCENTED = new RegExp(`^([A-Za-z])(${Object.keys(ACCENTS).join('|')})$`);

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  nbsp: '\u00a0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', shy: '\u00ad', zwnj: '\u200c', zwj: '\u200d',
  lrm: '\u200e', rlm: '\u200f',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', prime: '′', Prime: '″', iexcl: '¡', iquest: '¿',
  sect: '§', para: '¶', copy: '©', reg: '®', trade: '™', deg: '°', ordf: 'ª', ordm: 'º', sup1: '¹', sup2: '²', sup3: '³',
  frac12: '½', frac14: '¼', frac34: '¾', times: '×', divide: '÷', plusmn: '±', minus: '−', euro: '€', pound: '£',
  yen: '¥', cent: '¢', dagger: '†', Dagger: '‡', permil: '‰', larr: '←', rarr: '→', uarr: '↑', darr: '↓', hearts: '♥',
  acute: '´', grave: '`', circ: 'ˆ', tilde: '˜', uml: '¨', cedil: '¸', macr: '¯',
  aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', oslash: 'ø', Oslash: 'Ø', szlig: 'ß', eth: 'ð', ETH: 'Ð', thorn: 'þ',
  THORN: 'Þ', imath: 'ı', inodot: 'ı', lstrok: 'ł', Lstrok: 'Ł', dstrok: 'đ', Dstrok: 'Đ', hstrok: 'ħ', Hstrok: 'Ħ',
  tstrok: 'ŧ', Tstrok: 'Ŧ', eng: 'ŋ', ENG: 'Ŋ', kgreen: 'ĸ', napos: 'ŉ', ijlig: 'ĳ', IJlig: 'Ĳ', fnof: 'ƒ',
};

const GREEK =
  'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho _ Sigma Tau Upsilon Phi Chi Psi Omega'.split(' ');
GREEK.forEach((name, index) => {
  if (name === '_') return;
  NAMED[name] = String.fromCodePoint(0x391 + index);
  NAMED[name.toLowerCase()] = String.fromCodePoint(0x3b1 + index);
});
NAMED.sigmaf = 'ς';

/** Browsers read &#128; to &#159; as windows-1252, because that is what old pages meant. */
const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function fromNumber(digits: string, radix: number): string {
  const code = Number.parseInt(digits, radix);
  if (code >= 0x80 && code <= 0x9f) return WINDOWS_1252[code - 0x80]!;
  const isCharacter = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
  return isCharacter ? String.fromCodePoint(code) : '\ufffd';
}

function named(name: string): string | undefined {
  if (Object.hasOwn(NAMED, name)) return NAMED[name];
  const accented = ACCENTED.exec(name);
  if (accented === null) return undefined;
  const letter = (accented[1]! + ACCENTS[accented[2]!]!).normalize('NFC');
  return letter.length === 1 ? letter : undefined;
}

const REFERENCE = /&(?:#(\d{1,8});?|#[xX]([0-9a-fA-F]{1,8});?|([A-Za-z][A-Za-z0-9]{1,15});)/g;

/** Decodes character references; names that are not known stay as they are. */
export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(REFERENCE, (whole, decimal?: string, hex?: string, name?: string) => {
    if (decimal !== undefined) return fromNumber(decimal, 10);
    if (hex !== undefined) return fromNumber(hex, 16);
    return named(name!) ?? whole;
  });
}
