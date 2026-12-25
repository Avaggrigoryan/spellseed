import { describe, expect, it } from 'vitest';
import { harmless, ofHundred, quoted, Terminal, widthOf, wrap, type Stream } from '../src/terminal.ts';

function written(stream: Partial<Stream>, env: Record<string, string>, use: (terminal: Terminal) => void): string {
  let text = '';
  use(new Terminal({ write: (piece) => (text += piece), ...stream }, env));
  return text;
}

describe('widthOf', () => {
  it.each([['abc', 3], ['ẹ̀tọ́', 3], ['e\u0301', 1], ['漢字', 4], ['שָׁלוֹם', 4], ['\u001b[1mab\u001b[22m', 2], ['a\u200db', 2]])('%s takes %i columns', (text, width) => {
    expect(widthOf(text)).toBe(width);
  });
});

describe('wrap', () => {
  it('breaks between words and keeps long ones whole', () => {
    expect(wrap('one two three', 7)).toEqual(['one two', 'three']);
    expect(wrap('https://example.org/long a', 5)).toEqual(['https://example.org/long', 'a']);
    expect(wrap('', 5)).toEqual(['']);
  });
});

describe('ofHundred', () => {
  it('never rounds to a promise', () => {
    expect([0, 0.001, 0.5, 0.996, 1].map(ofHundred)).toEqual(['0 of 100', 'fewer than 1 of 100', '50 of 100', '99 of 100', '100 of 100']);
  });
});

describe('quoted', () => {
  it('puts quotation marks around names that a shell would take apart', () => {
    expect(quoted('ẹ̀kọ́/a-b.c')).toBe('ẹ̀kọ́/a-b.c');
    expect(quoted('C:\\texts\\a')).toBe('C:\\texts\\a');
    expect(quoted('my texts')).toBe('"my texts"');
  });
});

describe('harmless', () => {
  it('takes away what could steer a terminal', () => {
    expect(harmless('a\u001b]0;x\u0007b\nc')).toBe('a ]0;x b c');
    expect(harmless('letter\u202etxt.exe\u2069')).toBe('letter txt.exe ');
  });
});

describe('Terminal', () => {
  const show = (terminal: Terminal): void => terminal.heading(terminal.underlined('x'));

  it('uses styles in a terminal only, and not against the will of the person', () => {
    expect(written({ isTTY: true }, {}, show)).toBe('\u001b[1m\u001b[4;31mx\u001b[24;39m\u001b[22m\n');
    expect(written({}, {}, show)).toBe('x\n');
    expect(written({ isTTY: true }, { NO_COLOR: '1' }, show)).toBe('x\n');
    expect(written({ isTTY: true }, { TERM: 'dumb' }, show)).toBe('x\n');
  });

  it('lets nothing through that could steer the terminal, whoever forgot to look', () => {
    const evil = 'a\u001b[2Jb\u001b]0;title\u0007c\u009b1Ad\re\u202ef';
    for (const stream of [{ isTTY: true }, {}]) {
      const out = written(stream, {}, (terminal) => {
        terminal.line(evil);
        terminal.text(evil);
        terminal.table([[evil, evil]]);
        terminal.heading(evil);
      });
      expect(out.replace(/\u001b\[(1|22)m/g, '')).not.toMatch(/(?!\n)[\p{Cc}\u202a-\u202e]/u);
    }
    expect(written({}, {}, (terminal) => terminal.line('a\u001b[1mb\nc'))).toBe('ab\nc\n');
  });

  it('takes a terminal that does not know its size for a usual one', () => {
    const line = 'word '.repeat(15).trim();
    expect(written({ isTTY: true, columns: 0 }, {}, (terminal) => terminal.text(line))).toBe(`${line}\n`);
  });

  it('aligns columns by what is seen, and breaks the last one', () => {
    const rows = [['ẹ̀tọ́', '1', 'aaaa bbbb cccc dddd eeee'], ['abcdef', '1,000', 'x']];
    expect(written({ isTTY: true, columns: 40 }, { NO_COLOR: '1' }, (terminal) => terminal.table(rows, [{}, { right: true }]))).toBe(
      '  ẹ̀tọ́         1  aaaa bbbb cccc dddd\n                 eeee\n  abcdef  1,000  x\n',
    );
  });
});
