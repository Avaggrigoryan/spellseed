import { describe, expect, it } from 'vitest';
import { closest, readArguments, type Command } from '../src/command.ts';
import { cli, scratch } from './helpers.ts';

const command = {
  name: 'try', usage: '<file>', summary: '', about: [], examples: [], takes: { atLeast: 0 },
  options: [
    { name: 'title', value: '<text>', about: '' },
    { name: 'author', value: '<name>', many: true, about: '' },
    { name: 'limit', value: '<number>', about: '' },
    { name: 'private', about: '' },
  ],
  run: () => ({ data: {}, print() {} }),
} satisfies Command;

const read = (...argv: string[]) => readArguments(command, argv);

describe('readArguments', () => {
  it('sorts options from the rest, wherever they stand', () => {
    const args = read('a.txt', '--title', 'Two words', '--private', 'b.txt', '--author=Mair', '--author', 'Siân');
    expect(args.rest).toEqual(['a.txt', 'b.txt']);
    expect(args.text('title')).toBe('Two words');
    expect(args.texts('author')).toEqual(['Mair', 'Siân']);
    expect(args.has('private')).toBe(true);
    expect(args.has('limit')).toBe(false);
  });

  it('takes a dash alone, a negative-looking value and everything after -- as they are', () => {
    expect(read('-').rest).toEqual(['-']);
    expect(read('--title=--private').text('title')).toBe('--private');
    expect(read('--title', '-lar').text('title')).toBe('-lar');
    expect(read('--', '--title').rest).toEqual(['--title']);
  });

  it.each([
    [['--titel', 'x'], 'has no option --titel', 'Did you mean --title?'],
    [['-x'], 'has no option -x', 'spellseed try --help'],
    [['--title'], '--title needs a value', undefined],
    [['--title', '--private'], '--title needs a value', undefined],
    [['--title', 'a', '--title', 'b'], '--title is given twice', undefined],
    [['--private=yes'], '--private takes no value', undefined],
  ])('explains what is wrong with %j', (argv, message, hint) => {
    try {
      read(...argv);
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ exitCode: 2, message: expect.stringContaining(message) as string });
      if (hint) expect((error as { hint: string }).hint).toContain(hint);
    }
  });

  it('checks whole numbers', () => {
    expect(read('--limit', '12').whole('limit', 1)).toBe(12);
    for (const bad of ['0', '-3', '1.5', '1e3', 'many', '']) expect(() => read(`--limit=${bad}`).whole('limit', 1)).toThrow('whole number');
    expect(() => read('--limit', '70000').whole('limit', 1, 65535)).toThrow('from 1 to 65535');
  });
});

describe('closest', () => {
  it('finds what was meant, and stays quiet when nothing is near', () => {
    expect(closest('mesure', ['measure', 'merge', 'build'])).toBe('measure');
    expect(closest('xyz', ['measure', 'merge', 'build'])).toBeUndefined();
  });
});

describe('the command line as a whole', () => {
  const folder = scratch();

  it('names the app first in the help', async () => {
    for (const argv of [[], ['--help'], ['-h'], ['help']]) {
      const { code, out } = await cli(folder, argv);
      expect(code).toBe(0);
      expect(out.match(/^ {2}spellseed (\w+)/m)?.[1]).toBe('app');
    }
  });

  it('explains every command, with an example that the command understands', async () => {
    const { out: overview } = await cli(folder, ['--help']);
    const names = [...overview.matchAll(/^ {2}spellseed (\w+)/gm)].map((match) => match[1]!);
    expect(names.sort()).toEqual(['add', 'app', 'audit', 'build', 'copy', 'example', 'lint', 'measure', 'merge', 'new', 'settle', 'status', 'teach', 'words']);
    for (const name of names) {
      const { code, out } = await cli(folder, [name, '--help']);
      expect(code).toBe(0);
      expect(out).toBe((await cli(folder, ['help', name])).out);
      for (const option of ['--json', '--help']) expect(out).toContain(option);
      expect(out).toContain(`    spellseed ${name}`);
      expect(Math.max(...out.split('\n').map((line) => (line.includes('spellseed ') || line.includes('https:') ? 0 : line.length)))).toBeLessThanOrEqual(80);
    }
  });

  it.each([
    [['wrods'], 'There is no command "wrods".', 'Did you mean "words"?'],
    [['--json'], 'The command comes first', 'spellseed --help'],
    [['status'], 'Something is missing', 'spellseed status <project>'],
    [['status', 'a', 'b'], 'too much in this command: "b"', 'quotation marks'],
    [['status', 'nothing-here'], 'There is no project "nothing-here"', 'spellseed new'],
  ])('ends %j with exit code 2 and a way out', async (argv, message, hint) => {
    const { code, out, err } = await cli(folder, argv);
    expect(code).toBe(2);
    expect(out).toBe('');
    expect(err.replace(/\s+/g, ' ')).toContain(message);
    expect(err.replace(/\s+/g, ' ')).toContain(hint);
  });

  it('gives errors as JSON to programs', async () => {
    const { code, out, err } = await cli(folder, ['status', 'nothing-here', '--json']);
    expect(code).toBe(2);
    expect(JSON.parse(out)).toEqual({ error: { message: 'There is no project "nothing-here".', hint: expect.any(String) as string } });
    expect(err).toContain('There is no project');
  });

  it('says so when the mistake is its own, and shows the details only when asked', async () => {
    const assets = { webApp: () => { throw new TypeError('x is not a function'); }, hunspellWasm: () => new Uint8Array() };
    const { code, err } = await cli(folder, ['app'], { assets });
    expect(code).toBe(3);
    expect(err.replace(/\s+/g, ' ')).toContain('x is not a function This is a mistake in the program and not yours.');
    expect(err).not.toContain('program.ts');
    expect((await cli(folder, ['app'], { assets, env: { SPELLSEED_DEBUG: '1' } })).err).toMatch(/TypeError: x is not a function\n +at /);
  });
});
