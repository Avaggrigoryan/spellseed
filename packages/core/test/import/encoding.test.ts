import { describe, expect, test } from 'vitest';
import { ImportError, importFile } from '../../src/import/index.ts';

/** Text in a one-byte encoding, made by asking the decoder what each byte means. */
function encode(text: string, encoding: string): Uint8Array {
  const decoder = new TextDecoder(encoding);
  const byteOf = new Map(Array.from({ length: 256 }, (_, byte) => [decoder.decode(Uint8Array.of(byte)), byte]));
  return Uint8Array.from(text, (char) => {
    const byte = byteOf.get(char);
    if (byte === undefined) throw new Error(`${char} is not in ${encoding}`);
    return byte;
  });
}

function utf16(text: string, littleEndian: boolean, mark: boolean): Uint8Array {
  const units = (mark ? '\ufeff' : '') + text;
  const view = new DataView(new ArrayBuffer(units.length * 2));
  for (let i = 0; i < units.length; i++) view.setUint16(i * 2, units.charCodeAt(i), littleEndian);
  return new Uint8Array(view.buffer);
}

describe('Unicode is recognised', () => {
  const text = 'Привет, мир!\nКак дела, õun? 𞤀';
  test.each([
    ['utf-16le', true, true], ['utf-16be', false, true], ['utf-16le', true, false], ['utf-16be', false, false],
  ])('%s, little endian: %s, with mark: %s', (encoding, little, mark) => {
    expect(importFile('a.txt', utf16(text, little, mark))).toMatchObject({ text, encoding, needsEncoding: false, warnings: [] });
  });

  test('UTF-8 with a few broken characters is repaired, and the user is told', () => {
    const good = new TextEncoder().encode('Õhtul läks päike looja ja öö tuli. Külas põles tuli, õues lõõtsus tuul üle põldude, mööda öist mäekülge.');
    const result = importFile('a.txt', Uint8Array.from([...good, 0xc3, 0x20, 0x61]));
    expect(result.text.endsWith('mäekülge.\ufffd a')).toBe(true);
    expect(result).toMatchObject({ encoding: 'utf-8', needsEncoding: false });
    expect(result.warnings).toEqual(['1 character is damaged in this file and shown as \ufffd.']);
  });
});

describe('older encodings are offered, never guessed', () => {
  test.each([
    ['windows-1251', 'Жили-были старик со старухой у самого синего моря.'],
    ['koi8-u', 'Жили-були дід та баба, була в них курочка ряба.'],
    ['windows-1250', 'Příliš žluťoučký kůň úpěl ďábelské ódy.'],
    ['windows-1252', 'Où est-ce que le garçon a trouvé la forêt “enchantée” ?'],
    ['windows-1254', 'Güneş doğduğunda çocuklar ışıklı bahçeye çıkıyor.'],
    ['windows-1253', 'Μια φορά κι έναν καιρό ήταν ένας γέρος.'],
    ['windows-1255', 'היה היה פעם מלך זקן שגר בארמון גדול'],
    ['windows-1256', 'كان يا ما كان في قديم الزمان ملك عادل'],
    ['windows-1257', 'Vieną kartą gyveno senelis ir senelė, jie turėjo gražią šunį.'],
    // Seven encodings give this one plausible letters; only a speaker can tell which is right.
    ['iso-8859-10', 'Mun lean sápmelaš ja mun ásan Guovdageainnus, čáppa báikkis.'],
  ])('%s is among the previews and reads right', (encoding, text) => {
    const bytes = encode(text, encoding);
    const result = importFile('a.txt', bytes);
    expect(result).toMatchObject({ needsEncoding: true, text: '', encoding: '' });
    expect(result.previews.length).toBeLessThanOrEqual(10);
    // Encodings that give the same text are offered once, so the text is what counts.
    expect(result.previews.map((preview) => preview.text)).toContain(text);
    expect(importFile('a.txt', bytes, { encoding })).toMatchObject({ text, encoding, needsEncoding: false, previews: [] });
  });

  test('letters that do not go together put an encoding behind', () => {
    const first = (encoding: string, text: string) => importFile('a.txt', encode(text, encoding)).previews[0]!.text;
    for (const [encoding, text] of [
      ['windows-1251', 'Жили-были старик со старухой у самого синего моря.'],
      ['windows-1250', 'Příliš žluťoučký kůň úpěl ďábelské ódy.'],
      ['windows-1252', 'Où est-ce que le garçon a trouvé la forêt “enchantée” ?'],
      ['windows-1253', 'Μια φορά κι έναν καιρό ήταν ένας γέρος.'],
      ['windows-1256', 'كان يا ما كان في قديم الزمان ملك عادل'],
    ] as const) {
      expect(first(encoding, text)).toBe(text);
    }
  });

  test('previews show the lines that differ', () => {
    const bytes = encode(`${'plain line\n'.repeat(1000)}žluťoučký kůň`, 'windows-1250');
    expect(importFile('a.txt', bytes).previews[0]!.text).toBe('žluťoučký kůň');
  });

  test('a page may name its encoding, but Unicode wins over a wrong claim', () => {
    const page = (name: string) => `<meta http-equiv=Content-Type content="text/html; charset=${name}"><p>žluťoučký kůň`;
    expect(importFile('a.html', encode(page('windows-1250'), 'windows-1250'))).toMatchObject({
      text: 'žluťoučký kůň', encoding: 'windows-1250', needsEncoding: false,
    });
    expect(importFile('a.html', new TextEncoder().encode(page('windows-1250'))).text).toBe('žluťoučký kůň');
    expect(importFile('a.html', encode(page('nonsense'), 'windows-1250')).needsEncoding).toBe(true);
  });

  test('an encoding that does not exist is refused', () => {
    expect(() => importFile('a.txt', Uint8Array.of(0xe9), { encoding: 'nonsense' })).toThrow(ImportError);
  });
});
