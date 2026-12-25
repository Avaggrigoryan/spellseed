import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLexicon, exampleProject, exampleTeaching, exampleTruth } from '@spellseed/core';
import { checkCount, readArguments } from '../src/command.ts';
import { GROUPS } from '../src/program.ts';
import { program, put, SAMPLES, scratch } from './helpers.ts';

/** The program itself, started the way a shell does it. */

const has = (name: string, ...args: string[]): boolean => spawnSync(name, args).error === undefined;
const hasHunspell = has('hunspell', '--version');
const hasGit = has('git', '--version');
/** Windows has one when Git for Windows is in the PATH. */
const hasShell = has('sh', '-c', 'exit');
if (!hasHunspell) console.warn('SKIPPED: the program "hunspell" is not installed, so no dictionary was checked with it.');
if (!hasGit) console.warn('SKIPPED: git is not installed, so merging through git was not tried.');

const SOURCE = fileURLToPath(new URL('../src/entries/source.ts', import.meta.url));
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
    // Those the texts bring, and more forms of them than the texts have.
    const inTexts = new Set(buildLexicon(exampleProject()).entries.map(({ word }) => word));
    const words = accepted.trim().split('\n');
    expect(words.length).toBeGreaterThan(700);
    expect(words.filter((word) => !inTexts.has(word)).length).toBeGreaterThan(20);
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

  it.skipIf(!hasShell)('waits for a slow program that pipes something in', () => {
    // Node makes the pipe one that says "nothing yet" instead of waiting.
    const slow = `const { stdout } = process; stdout.write('mirat\\n'); setTimeout(() => stdout.write('kosha\\n'), 700)`;
    const { status, stdout } = spawnSync('sh', ['-c', `"${process.execPath}" -e "${slow}" | "${process.execPath}" "${SOURCE}" words talori --accept - --json`], { cwd: folder, encoding: 'utf8' });
    expect([status, JSON.parse(stdout)]).toMatchObject([0, { yes: 2 }]);
  });

  it.skipIf(!hasShell)('ends quietly when nobody reads on', () => {
    const { status, stdout, stderr } = spawnSync('sh', ['-c', `"${process.execPath}" "${SOURCE}" words talori --json | head -c 20`], { cwd: folder, encoding: 'utf8' });
    expect([status, stdout.length, stderr]).toEqual([0, 20, '']);
  });
});

describe('docs/CLI.md', () => {
  const guide = readFileSync(new URL('../../../docs/CLI.md', import.meta.url), 'utf8');
  const lines = [...guide.matchAll(/^```(?:yaml)?\n([^]*?)^```$/gm)].flatMap(([, block]) => block!.split('\n'));
  const commands = lines.flatMap((line) => /^(?: *- run: )?spellseed (.+)$/.exec(line)?.[1] ?? [])
    .map((line) => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, plain]) => quoted ?? plain!));
  const isAboutWelsh = (command: string[]): boolean => command.some((word) => /welsh|cy\./.test(word));

  it('has a worked example that works exactly as it is printed', () => {
    const place = file('guide');
    mkdirSync(place);
    const example = commands.filter((command) => !isAboutWelsh(command));
    expect(example.map(([name]) => name)).toEqual(
      ['example', 'new', 'add', 'status', 'teach', 'teach', 'teach', 'words', 'measure', 'build', 'words', 'words', 'lint', 'audit']);
    for (const command of example) expect([command, program(place, command)]).toEqual([command, { code: 0, out: expect.any(String) as string, err: '' }]);
    const truth = exampleTruth().words;
    const members = readFileSync(path.join(place, 'talori/patterns/tala.tsv'), 'utf8').trim().split('\n').slice(1).map((line) => line.split('\t'));
    // What the guide tells people to answer is right.
    for (const [word, verdict] of members) expect([word, truth.has(`${word}no`) && truth.has(`${word}shi`)]).toEqual([word, verdict === 'yes']);
    expect(program(place, ['status', 'talori']).out).toContain('1,217 different ones');
  }, 60_000);

  it('has no command in it that the program does not understand', () => {
    expect(commands.filter(isAboutWelsh).length).toBeGreaterThan(10);
    for (const [name, ...rest] of commands) {
      const command = GROUPS.flatMap((group) => group.commands).find((one) => one.name === name)!;
      expect(() => checkCount(command, readArguments(command, rest)), [name, ...rest].join(' ')).not.toThrow();
    }
  });
});

describe('spellseed app', () => {
  it('serves until Ctrl+C, and a second one finds the first', async () => {
    const web = fileURLToPath(new URL('../../web/dist/index.html', import.meta.url));
    if (!existsSync(web)) return console.warn('SKIPPED: the web app has not been built (npm run build:web).');
    const port = String(20_000 + (process.pid % 20_000));
    const app = spawn(process.execPath, [SOURCE, 'app', '--no-open', '--json', '--port', port], { stdio: ['ignore', 'pipe', 'inherit'] });
    const { address } = JSON.parse(await new Promise<string>((resolve) => app.stdout.once('data', (data) => resolve(String(data))))) as { address: string };
    expect(address).toBe(`http://127.0.0.1:${port}/`);
    expect(await (await fetch(address)).text()).toBe(readFileSync(web, 'utf8'));
    expect(JSON.parse(program(folder, ['app', '--no-open', '--json', '--port', port]).out)).toEqual({ address, port: Number(port), alreadyRunning: true });
    app.kill('SIGINT');
    const code = await new Promise((resolve) => app.once('exit', resolve));
    // On Windows one program cannot press Ctrl+C in another, it can only end it.
    if (process.platform !== 'win32') expect(code).toBe(0);
  });
});

describe.skipIf(!hasGit)('with git', () => {
  const repository = file('repository');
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
  function fromGuide(beginning: string): string {
    const guide = readFileSync(new URL('../../../docs/CLI.md', import.meta.url), 'utf8');
    const start = guide.indexOf(`\`\`\`\n${beginning}`) + 4;
    return guide.slice(start, guide.indexOf('```', start));
  }

  it('merges what two people did at the same time, as the guide says', () => {
    mkdirSync(repository);
    git('init', '-q', '-b', 'main');
    writeFileSync(path.join(repository, '.gitattributes'), fromGuide('spellseed.json merge='));
    for (const line of fromGuide('git config ').trim().split('\n')) {
      const [, key, value] = /^git config (\S+) "(.*)"$/.exec(line)!;
      git('config', key!, value!.replace(/^spellseed /, `"${process.execPath}" "${SOURCE}" `));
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
    expect([texts.length, states.yes, endings.length]).toEqual([3, 3, 1]);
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
    expect(conflict.text.replace(/\s+/g, ' ')).toContain('heddiw: one copy says "yes", the other "no". It is left open until somebody settles it.');
    // Nothing is broken meanwhile: the file has no conflict markers in it.
    expect(program(repository, ['status', 'welsh']).code).toBe(0);
    const { open } = JSON.parse(program(repository, ['settle', 'welsh', '--json']).out) as Record<string, any>;
    expect(open).toMatchObject([{ number: 1, question: 'Does heddiw belong into the dictionary?' }]);
    work(['settle', 'welsh', open[0].a.startsWith('no') ? '1a' : '1b']);
    git('add', '-A');
    expect(git('commit', '-qm', 'Talked about it').status).toBe(0);
    const { words } = JSON.parse(program(repository, ['words', 'welsh', '--no', '--json']).out) as Record<string, any>;
    expect(words).toMatchObject([{ word: 'heddiw' }]);
  }, 60_000);
});
