import { describe, expect, test } from 'vitest';
import { IMPORT_EXTENSIONS, ImportError, importFile } from '../../src/import/index.ts';

const utf8 = (text: string) => new TextEncoder().encode(text);
const read = (name: string, text: string) => importFile(name, utf8(text));
const textOf = (name: string, text: string) => read(name, text).text;
const problem = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof ImportError ? error.code : error;
  }
  return 'no error';
};

describe('plain text', () => {
  test('comes back as it is, with \\n line ends and without a byte-order mark', () => {
    expect(read('C:\\texts\\Muinas.jutt.TXT', '\ufeffEile\r\nõhtul\rkõndis')).toEqual({
      title: 'Muinas.jutt', text: 'Eile\nõhtul\nkõndis', encoding: 'utf-8', warnings: [], needsEncoding: false, previews: [],
    });
  });

  test('titles are one clean line of at most 200 characters', () => {
    expect(read('/home/me/ko\u0301\tb\u0007 .txt', 'a').title).toBe('kó b');
    expect([...read(`${'𞤀'.repeat(300)}.txt`, 'a').title]).toHaveLength(200);
  });

  test('a file without letters is read, with a warning', () => {
    expect(read('a.txt', '12 34').warnings).toEqual(['There are no letters in this file.']);
    expect(read('a.txt', '').warnings).toHaveLength(1);
  });
});

describe('Markdown', () => {
  test('loses its markup and keeps its words', () => {
    const source = [
      '---', 'title: x', '---', '# Heading *one*', '', 'Some **bold** and _it_ snake_case, `code` and ~~gone~~.', '',
      '- item', '2. [link](https://e.org/a "T") ![pic](p.png) [ref][1]', '> quoted', '', '```js', 'let hidden = 1;', '```',
      '[1]: https://e.org', '| cell a | cell \\| b |', '|---|:-:|', '\\*form esc\\*aped \\_\\_init\\_\\_',
    ].join('\n');
    expect(textOf('a.md', source)).toBe(
      ['Heading one', '', 'Some bold and it snake_case,   and gone.', '', 'item', 'link pic ref', 'quoted', '', '',
        'cell a', 'cell | b', '', '*form esc*aped __init__'].join('\n'),
    );
  });

  test('a picture can be the text of a link', () => {
    expect(textOf('a.md', '[![logo](a.png)](https://e.org) after')).toBe('logo after');
  });

  test('a backtick inside a word is an apostrophe, not code', () => {
    expect(textOf('a.md', 'go`zal qo`shiq')).toBe('go`zal qo`shiq');
  });

  test('HTML inside is read as HTML', () => {
    expect(textOf('a.md', 'one<br>two <b>th</b>ree &amp; four')).toBe('one\ntwo three & four');
  });
});

describe('tables', () => {
  test('cells with letters come one per line; quoted cells may hold anything', () => {
    expect(textOf('a.csv', 'word,n\n"a, ""b""\nc",12\nõun,3')).toBe('word\nn\na, "b"\nc\nõun');
  });

  test.each([['a.csv', 'maja;kaks, kolm\n1;2'], ['a.tsv', 'maja\tkaks, kolm'], ['b.csv', 'maja\tkaks, kolm\tx1']])(
    'other separators: %s %j',
    (name, source) => expect(textOf(name, source).split('\n').slice(0, 2)).toEqual(['maja', 'kaks, kolm']),
  );

  test('a quote that is never closed does not swallow the rest', () => {
    expect(textOf('a.csv', '"maja,kala\npuu,vesi')).toBe('"maja\nkala\npuu\nvesi');
  });
});

describe('subtitles', () => {
  test('SubRip: only what is said, and rolling captions once', () => {
    const source = '1\n00:00:01,000 --> 00:00:02,000\n<i>Tere,</i>\nmaailm\n\n2\n00:00:02,000 --> 00:00:03,000\nmaailm\n{\\an8}2020 on käes\n';
    expect(textOf('a.srt', source)).toBe('Tere,\nmaailm\n2020 on käes');
  });

  test('WebVTT: headers, notes and voice tags go', () => {
    const source = 'WEBVTT - title\n\nNOTE a comment\nmore\n\nintro\n00:01.000 --> 00:02.000 align:start\n<v Ann>Tere &amp; head aega\n\nSTYLE\n::cue {}';
    expect(textOf('a.vtt', source)).toBe('Tere & head aega');
  });
});

describe('HTML', () => {
  test('gives the title and what a reader sees', () => {
    const page =
      '<!DOCTYPE html><html><head><title> My\n page </title><style>p > a {}</style></head><body>' +
      '<script>if (a < b) document.write("<p>no</p>")</script><!-- not <b>this</b> -->' +
      '<h1>H</h1><p>one <b>t</b>wo\n three<br>four</p><ul><li>a<li>b</ul><p title="a > b">five<sup>12</sup> 6<sup>th</sup>' +
      '<noscript>no</noscript></p><pre>x\n  y</pre></body></html>';
    expect(read('page.htm', page)).toMatchObject({ title: 'My page', text: 'H\n\none two three\nfour\n\na\nb\n\nfive 6th\n\nx\ny' });
  });

  test('a page without a title takes the name of the file', () => {
    expect(read('page.html', '<p>a').title).toBe('page');
  });

  test('character references', () => {
    const source = '&eacute;&scaron;&#x0219;&#537;&Auml;&omega;&#146;&lt;b&gt;&unknown;&#xD800;&#x110000; &amp;eacute; AT&T &zwnj;';
    expect(textOf('a.html', source)).toBe('éšșșÄω’<b>&unknown;\ufffd\ufffd &eacute; AT&T \u200c');
  });

  test('broken pages still give their text', () => {
    expect(textOf('a.html', '<p>one <a href="x>two</a> three')).toBe('one two three');
    expect(textOf('a.html', 'if a < b and c > d')).toBe('if a < b and c > d');
    expect(textOf('a.html', 'one <!-- never closed')).toBe('one');
    expect(textOf('a.html', 'one <b')).toBe('one <b');
  });
});

describe('what cannot be read', () => {
  test.each([
    ['a.pdf', '%PDF-1.7'], ['a.txt', '%PDF-1.7'], ['a.rtf', '{\\rtf1'], ['a.doc', 'x'], ['a.xyz', 'x'], ['noextension', 'x'],
    ['.txt', 'x'], ['a.constructor', 'x'], ['a.__proto__', 'x'],
  ])('%s is refused', (name, content) => expect(problem(() => read(name, content))).toBe('unsupported'));

  test('advice names the formats that work', () => {
    expect(() => read('a.xyz', 'x')).toThrow(IMPORT_EXTENSIONS.join(', '));
    expect(() => read('a.pdf', '%PDF-')).toThrow(/copy the text/);
  });

  test('binary data with a text name', () => {
    expect(problem(() => importFile('a.txt', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 1, 2, 3])))).toBe('not-text');
  });

  test('a file over 100 MB is refused before it is read', () => {
    expect(problem(() => importFile('a.txt', new Uint8Array(100 * 1024 * 1024 + 1)))).toBe('too-large');
  });
});

test('hostile files take no longer than their length allows', () => {
  const started = performance.now();
  const pieces: Record<string, string[]> = {
    'a.html': ['<', '<a ', '<a "', "<a '", '</', '<!--', '<!a>', '&', '&#', '<sup>1', '<title>', '<svg>', '<pre>'],
    'a.md': ['[', '[a](', '![', '`', '``a', '_', '*', '> ', '[a][', '~~~\n', '[x]: '],
    'a.csv': ['"', '""', ',', '",'],
    'a.srt': ['1:', '\n\n', '{\\', '00:00:01,000 -->', '\n '],
  };
  for (const [name, list] of Object.entries(pieces)) for (const piece of list) read(name, piece.repeat(100_000));
  // About a second here; a step that went back over the text for every piece would take minutes.
  expect(performance.now() - started).toBeLessThan(15_000);
});
