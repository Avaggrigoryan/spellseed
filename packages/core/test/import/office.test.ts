import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, test } from 'vitest';
import { ImportError, importFile } from '../../src/import/index.ts';

const pack = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])) as Zippable);

const WORD = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const document = (body: string) => `<?xml version="1.0"?><w:document ${WORD}><w:body>${body}</w:body></w:document>`;
const p = (...runs: string[]) => `<w:p>${runs.join('')}</w:p>`;
const r = (text: string, properties = '') => `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const docx = (body: string, more: Record<string, string> = {}) =>
  importFile('Lugu.docx', pack({ '[Content_Types].xml': '<Types/>', 'word/document.xml': document(body), ...more }));

const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof ImportError ? error.code : error;
  }
  return 'no error';
};

describe('.docx', () => {
  test('one line per paragraph; words cut into runs are whole again', () => {
    expect(docx(p(r('Õh'), r('tul', '<w:b/>'), r(' &amp; öö')) + p() + p(r('teine')))).toEqual({
      title: 'Lugu', text: 'Õhtul & öö\n\nteine', encoding: 'utf-8', warnings: [], needsEncoding: false, previews: [],
    });
  });

  test('breaks, tabs and hyphens', () => {
    const run = '<w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t><w:noBreakHyphen/><w:t>d</w:t><w:softHyphen/><w:t>e</w:t></w:r>';
    expect(docx(p(run)).text).toBe('a\tb\nc-de');
  });

  test('deleted and moved-away text, field codes, comments and readings are left out', () => {
    const body = p(
      r('uus '), '<w:del><w:r><w:tab/><w:delText>vana</w:delText><w:br/></w:r></w:del>', `<w:ins>${r('lisatud')}</w:ins>`,
      `<w:moveFrom>${r('siit')}</w:moveFrom>`, '<w:r><w:instrText>HYPERLINK "x"</w:instrText></w:r>',
      `<w:ruby><w:rt>${r('かん')}</w:rt><w:rubyBase>${r(' 漢')}</w:rubyBase></w:ruby>`,
    );
    expect(docx(body, { 'word/comments.xml': document(p(r('märkus'))) }).text).toBe('uus lisatud 漢');
  });

  test('raised numbers are note marks, raised letters are not', () => {
    const raised = '<w:vertAlign w:val="superscript"/>';
    expect(docx(p(r('sõna'), r('12', raised), r(' 5'), r('th', raised))).text).toBe('sõna 5th');
  });

  test('a text box is read once, and its paragraph does not cut the one around it', () => {
    const box = (text: string) => `<w:txbxContent>${p(r(text))}</w:txbxContent>`;
    const run = `<w:r><mc:AlternateContent><mc:Choice>${box('kast')}</mc:Choice><mc:Fallback>${box('kast')}</mc:Fallback></mc:AlternateContent></w:r>`;
    expect(docx(p(r('üm'), run, r('ber'))).text).toBe('kast\nümber');
  });

  test('notes come after the text', () => {
    const text = docx(p(r('tekst')), { 'word/endnotes.xml': document(p(r('lõpp'))), 'word/footnotes.xml': document(p(r('jalg'))) }).text;
    expect(text).toBe('tekst\n\njalg\n\nlõpp');
  });

  test('other prefixes and a numbered main part, as some programs write them', () => {
    const xml = '<x:document xmlns:x="http://purl.oclc.org/ooxml/wordprocessingml/main"><x:p><x:r><x:t>tere</x:t></x:r></x:p></x:document>';
    expect(importFile('a.docx', pack({ 'word/document2.xml': xml })).text).toBe('tere');
  });
});

describe('.odt', () => {
  const ODF = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';
  const odt = (body: string, manifest = '<manifest/>') =>
    importFile('Lugu.odt', pack({
      'content.xml': `<office:document-content ${ODF}><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
      'META-INF/manifest.xml': manifest,
    }));

  test('headings, spans, spaces, tabs and breaks', () => {
    const body = '<text:h>Peal<text:span>kiri</text:span></text:h>\n<text:p>a<text:s text:c="3"/>b<text:tab/>c<text:line-break/>d\n   e</text:p>';
    expect(odt(body).text).toBe('Pealkiri\na   b\tc\nd e');
  });

  test('notes come after the text and do not cut the word they hang on', () => {
    const note = '<text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>jalg</text:p></text:note-body></text:note>';
    expect(odt(`<text:p>sõ${note}na</text:p>`).text).toBe('sõna\n\njalg');
  });

  test('deleted text, comments and picture descriptions are left out', () => {
    const body =
      '<text:tracked-changes><text:deletion><text:p>vana</text:p></text:deletion></text:tracked-changes>' +
      '<text:p>uus<office:annotation><text:p>märkus</text:p></office:annotation><svg:title>pilt</svg:title></text:p>';
    expect(odt(body).text).toBe('uus');
  });

  test('a password is recognised', () => {
    expect(code(() => odt('', '<manifest><encryption-data/></manifest>'))).toBe('protected');
  });

  test('millions of spaces do not fill the memory', () => {
    const result = odt(`<text:p>a${'<text:s text:c="999999999"/>'.repeat(20_000)}b</text:p>`);
    expect(result.text.length).toBeLessThan(200_000);
  });
});

describe('files that are not what they say', () => {
  test('damaged, empty or something else', () => {
    const good = pack({ 'word/document.xml': document(p(r('x'))) });
    expect(code(() => importFile('a.docx', new Uint8Array()))).toBe('damaged');
    expect(code(() => importFile('a.docx', strToU8('just text')))).toBe('damaged');
    expect(code(() => importFile('a.docx', good.subarray(0, good.length / 2)))).toBe('damaged');
    expect(code(() => importFile('a.odt', good))).toBe('damaged');
    expect(code(() => importFile('a.docx', pack({ 'content.xml': '<a/>' })))).toBe('damaged');
  });

  test('old or password-protected Office files', () => {
    expect(code(() => importFile('a.docx', Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)))).toBe('protected');
  });

  test('a flipped byte anywhere gives text or a clear error, never another one', () => {
    const good = pack({ 'word/document.xml': document(p(r('Tere tulemast koju, vana sõber!'))) });
    const outcomes = new Set<unknown>();
    for (let i = 0; i < good.length; i++) {
      const bad = good.slice();
      bad[i] = bad[i]! ^ 0xff;
      outcomes.add(code(() => importFile('a.docx', bad)));
    }
    for (const outcome of outcomes) expect(['no error', 'damaged', 'not-text', 'too-large', 'protected']).toContain(outcome);
    expect(outcomes).toContain('damaged');
  });

  test('a zip bomb is refused by its declared size, and a lying one cannot grow', () => {
    const sizeOffset = (zip: Uint8Array, signature: number[]) => zip.findIndex((_, i) => signature.every((byte, k) => zip[i + k] === byte));
    const bomb = zipSync({ 'word/document.xml': new Uint8Array(210 * 1024 * 1024) }, { level: 1 });
    expect(bomb.length).toBeLessThan(5 * 1024 * 1024);
    expect(code(() => importFile('a.docx', bomb))).toBe('too-large');

    // The same archive claiming to hold 1,000 bytes: in the central directory, where sizes are read.
    const central = sizeOffset(bomb, [0x50, 0x4b, 0x01, 0x02]);
    new DataView(bomb.buffer, bomb.byteOffset).setUint32(central + 24, 1000, true);
    const started = performance.now();
    expect(['damaged', 'not-text']).toContain(code(() => importFile('a.docx', bomb)));
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test('a small file cannot open millions of paragraphs, or blow up when it is unpacked', () => {
    const inside = (depth: number) => `${'<w:p>'.repeat(depth)}${r('x')}${'</w:p>'.repeat(depth)}`;
    expect(docx(inside(50)).text).toBe('x');
    expect(code(() => docx(inside(1000)))).toBe('damaged');
    expect(code(() => importFile('a.odt', pack({ 'content.xml': '<text:p>'.repeat(1000) })))).toBe('damaged');
    // Ten megabytes from ten kilobytes.
    const bytes = pack({ 'word/document.xml': document('<w:p>'.repeat(2_000_000)) });
    expect(bytes.length).toBeLessThan(60_000);
    expect(code(() => importFile('a.docx', bytes))).toBe('too-large');
  });

  test('names of parts that are not read do not matter', () => {
    expect(importFile('a.docx', pack({ '/odd/../name': 'x', 'word/document.xml': document(p(r('tere'))) })).text).toBe('tere');
  });

  test('entities declared by a document are not expanded', () => {
    const xml = `<!DOCTYPE d [<!ENTITY a "boom"><!ENTITY b "&a;&a;">]>${document(p(r('x&b;y'))).replace('<?xml version="1.0"?>', '')}`;
    expect(importFile('a.docx', pack({ 'word/document.xml': xml })).text).toBe('x&b;y');
    const many = document(p(r('x'))).replace('<w:body>', `${'<!a>'.repeat(300_000)}<w:body>`);
    // Not packed, because so much of the same would be refused.
    expect(importFile('a.docx', zipSync({ 'word/document.xml': strToU8(many) }, { level: 0 })).text).toBe('x');
  });
});
