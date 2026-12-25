import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exampleTeaching } from '@spellseed/core';
import { program, put, SAMPLES, scratch } from './helpers.ts';

/** The program itself, started the way a shell does it. */

const has = (name: string, ...args: string[]): boolean => spawnSync(name, args).error === undefined;
const hasHunspell = has('hunspell', '--version');
const hasGit = has('git', '--version');
if (!hasHunspell) console.warn('SKIPPED: the program "hunspell" is not installed, so no dictionary was checked with it.');
if (!hasGit) console.warn('SKIPPED: git is not installed, so merging through git was not tried.');

const folder = scratch();
const file = (...parts: string[]): string => path.join(folder, ...parts);

describe('the program', () => {
  it('prints its version and the help', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(program(folder, ['--version'])).toEqual({ code: 0, out: `${version}\n`, err: '' });
    expect(program(folder, []).out).toMatch(/^Spellseed .*\n/);
  });

  it('goes the whole way with the example', () => {
    const steps = [
      ['example', 'talori'], ['status', 'talori'],
      ...exampleTeaching.flatMap(({ base, forms }) => [['teach', 'talori', base, ...forms], ['teach', 'talori', base, '--accept-similar']]),
      ['measure', 'talori'], ['build', 'talori'],
      ['lint', 'talori/dist/mis-x-talori.aff', 'talori/dist/mis-x-talori.dic'],
    ];
    for (const step of steps) expect([step, program(folder, step)]).toEqual([step, { code: 0, out: expect.any(String) as string, err: '' }]);
    const { out } = program(folder, ['build', 'talori']);
    for (const name of readdirSync(file('talori/dist'))) expect(out).toContain(name);
  }, 60_000);

  it.skipIf(!hasHunspell)('makes a dictionary that hunspell reads the same way', () => {
    const accepted = readFileSync(file('talori/dist', readdirSync(file('talori/dist')).find((name) => name.endsWith('.txt'))!), 'utf8');
    expect(accepted.split('\n').length).toBeGreaterThan(1000);
    const underlined = (input: string): string[] =>
      execFileSync('hunspell', ['-d', file('talori/dist/mis-x-talori'), '-i', 'utf-8', '-l'], { input, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C.UTF-8' } }).split('\n').filter(Boolean);
    expect(underlined(accepted)).toEqual([]);
    // Every form of what was taught is known, and what was not taught is not.
    expect(underlined(exampleTeaching.flatMap(({ base, forms }) => [base, ...forms]).join('\n'))).toEqual([]);
    expect(underlined('talaxi\nqwerty\n')).toEqual(['talaxi', 'qwerty']);
  });

  it.skipIf(!hasHunspell).each(Object.entries(SAMPLES))('makes one for %s, too', (tag, text) => {
    put(folder, `${tag}.txt`, text);
    program(folder, ['new', tag, '--language', tag]);
    program(folder, ['add', tag, `${tag}.txt`]);
    const { words } = JSON.parse(program(folder, ['words', tag, '--json']).out) as { words: { word: string }[] };
    program(folder, ['words', tag, '--accept', '-'], {}, words.map(({ word }) => word).join('\n'));
    expect(program(folder, ['build', tag, '--format', 'hunspell,txt']).code).toBe(0);
    const list = readFileSync(file(tag, 'dist', readdirSync(file(tag, 'dist')).find((name) => name.endsWith('.txt'))!));
    const left = execFileSync('hunspell', ['-d', file(tag, 'dist', tag), '-i', 'utf-8', '-l'], { input: list, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C.UTF-8' } });
    expect(left).toBe('');
  });

  it('keeps to itself where styles are not wanted', () => {
    expect(program(folder, ['status', 'talori']).out).not.toContain('\u001b');
  });

  it('ends quietly when nobody reads on', () => {
    const { status, stdout, stderr } = spawnSync('sh', ['-c', `"${process.execPath}" "${fileURLToPath(new URL('../src/entries/source.ts', import.meta.url))}" words talori --json | head -c 20`], { cwd: folder, encoding: 'utf8' });
    expect([status, stdout.length, stderr]).toEqual([0, 20, '']);
  });
});

describe('spellseed app', () => {
  it('serves until Ctrl+C, and a second one finds the first', async () => {
    const source = fileURLToPath(new URL('../src/entries/source.ts', import.meta.url));
    const web = fileURLToPath(new URL('../../web/dist/index.html', import.meta.url));
    if (!existsSync(web)) return console.warn('SKIPPED: the web app has not been built (npm run build:web).');
    const port = String(20_000 + (process.pid % 20_000));
    const app = spawn(process.execPath, [source, 'app', '--no-open', '--json', '--port', port], { stdio: ['ignore', 'pipe', 'inherit'] });
    const { address } = JSON.parse(await new Promise<string>((resolve) => app.stdout.once('data', (data) => resolve(String(data))))) as { address: string };
    expect(address).toBe(`http://127.0.0.1:${port}/`);
    expect(await (await fetch(address)).text()).toBe(readFileSync(web, 'utf8'));
    expect(JSON.parse(program(folder, ['app', '--no-open', '--json', '--port', port]).out)).toEqual({ address, port: Number(port), alreadyRunning: true });
    app.kill('SIGINT');
    expect(await new Promise((resolve) => app.once('exit', resolve))).toBe(0);
  });
});

describe.skipIf(!hasGit)('with git', () => {
  const repository = file('repository');
  const source = fileURLToPath(new URL('../src/entries/source.ts', import.meta.url));
  const git = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync('git', args, {
      cwd: repository, encoding: 'utf8',
      env: { PATH: process.env['PATH'], GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: 'a@example.org', GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: 'a@example.org' },
    });
    return { status, text: stdout + stderr };
  };
  const work = (...steps: string[][]): void => {
    for (const [command, ...args] of steps) expect([command, args, program(repository, [command!, ...args]).code]).toEqual([command, args, 0]);
  };
  const answer = (option: string, words: string): void => void program(repository, ['words', 'welsh', option, '-'], {}, words);

  /** The lines that docs/CLI.md tells people to write, taken from there. */
  function fromGuide(title: string): string {
    const guide = readFileSync(new URL('../../../docs/CLI.md', import.meta.url), 'utf8');
    return new RegExp(`${title}[^]*?\n\`\`\`\n([^]*?)\`\`\``).exec(guide)![1]!;
  }

  it('merges what two people did at the same time, as the guide says', () => {
    mkdirSync(repository);
    git('init', '-q', '-b', 'main');
    writeFileSync(path.join(repository, '.gitattributes'), fromGuide('\\.gitattributes'));
    for (const line of fromGuide('git config').trim().split('\n')) {
      const [, key, value] = /^git config (\S+) "(.*)"$/.exec(line)!;
      git('config', key!, value!.replace(/^spellseed /, `"${process.execPath}" "${source}" `));
    }
    writeFileSync(path.join(repository, 'a.txt'), 'Mae llyfr yma. Mae llyfrau yma. Mae ysgol yma.');
    writeFileSync(path.join(repository, 'b.txt'), 'Mae coleg yno. Mae colegau yno.');
    writeFileSync(path.join(repository, 'c.txt'), 'Mae pobl yno heddiw.');
    work(['new', 'welsh', '--language', 'cy'], ['add', 'welsh', 'a.txt'], ['copy', 'welsh', 'welsh.spellseed']);
    git('add', '-A');
    expect(git('commit', '-qm', 'Begin').status).toBe(0);

    git('switch', '-qc', 'mair');
    work(['add', 'welsh', 'b.txt'], ['teach', 'welsh', 'llyfr', 'llyfrau']);
    answer('--accept', 'ysgol\nyma');
    git('add', '-A');
    git('commit', '-qm', 'Mair');

    git('switch', '-q', 'main');
    work(['add', 'welsh', 'c.txt']);
    answer('--accept', 'pobl');
    git('add', '-A');
    git('commit', '-qm', 'Sian');

    const merged = git('merge', '-m', 'Together', 'mair');
    expect([merged.status, merged.text]).toEqual([0, expect.any(String)]);
    const { texts, states, endings, problems } = JSON.parse(program(repository, ['status', 'welsh', '--json']).out) as Record<string, any>;
    expect([texts.length, states.yes, endings.length]).toEqual([3, 5, 1]);
    expect(problems.filter(({ severity }: { severity: string }) => severity === 'error')).toEqual([]);

    // Now the two disagree.
    git('switch', '-qc', 'again');
    answer('--reject', 'heddiw');
    git('commit', '-qam', 'No');
    git('switch', '-q', 'main');
    answer('--accept', 'heddiw');
    git('commit', '-qam', 'Yes');
    const conflict = git('merge', 'again');
    expect(conflict.status).toBe(1);
    expect(conflict.text.replace(/\s+/g, ' ')).toContain('heddiw: one copy says "yes", the other "no". It is left open, with a note.');
    // Nothing is broken meanwhile: the file has no conflict markers in it.
    expect(program(repository, ['status', 'welsh']).code).toBe(0);
    expect(git('commit', '-qam', 'Talked about it').status).toBe(0);
  }, 60_000);
});
