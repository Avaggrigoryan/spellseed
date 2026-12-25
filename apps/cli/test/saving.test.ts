import {
  chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alone } from '../src/files/lock.ts';
import { openProject, saveProject, type OpenProject } from '../src/files/project.ts';
import { changeFiles, finishSaving, writeFileSafely } from '../src/files/write.ts';
import { cli, data, put, SAMPLES, scratch } from './helpers.ts';

/** Lets renames of some files fail, the way Windows does when another program has them open. */
const locked = vi.hoisted(() => ({ names: [] as string[] }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  return {
    ...fs,
    renameSync(from: string, to: string) {
      if (locked.names.some((name) => to.endsWith(name))) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      fs.renameSync(from, to);
    },
  };
});
afterEach(() => void (locked.names = []));

/** Windows lets only administrators and developers make links. */
const canLink = (() => {
  const place = scratch();
  try {
    symlinkSync(path.join(place, 'a'), path.join(place, 'b'));
    return readlinkSync(path.join(place, 'b')).endsWith('a');
  } catch {
    return false;
  }
})();

const folder = scratch();
const read = (...parts: string[]): string => readFileSync(path.join(folder, ...parts), 'utf8');

/** Everything in a folder, to compare it with later. */
function snapshot(name: string): Record<string, string> {
  const files = readdirSync(path.join(folder, name), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return Object.fromEntries(files.map((entry) => path.join(entry.parentPath, entry.name)).sort().map((file) => [file, readFileSync(file, 'latin1')]));
}

describe('writeFileSafely', () => {
  it('replaces a file whole, keeps who may read it, and leaves nothing else behind', () => {
    put(folder, 'a.txt', 'old');
    chmodSync(path.join(folder, 'a.txt'), 0o600);
    writeFileSafely(path.join(folder, 'a.txt'), Buffer.from('new'), 'a.txt', 'linux');
    expect(read('a.txt')).toBe('new');
    // Windows keeps this elsewhere, and Node only shows whether a file may be written to.
    if (process.platform !== 'win32') expect(statSync(path.join(folder, 'a.txt')).mode & 0o777).toBe(0o600);
    expect(readdirSync(folder)).toEqual(['a.txt']);
  });

  it.skipIf(!canLink)('writes through a link instead of replacing it', () => {
    symlinkSync(path.join(folder, 'a.txt'), path.join(folder, 'link.txt'));
    writeFileSafely(path.join(folder, 'link.txt'), Buffer.from('through'), 'link.txt', 'linux');
    expect(read('a.txt')).toBe('through');
    rmSync(path.join(folder, 'link.txt'));
  });

  it('keeps the old file when the new one cannot take its place', () => {
    const before = read('a.txt');
    locked.names = ['a.txt'];
    expect(() => writeFileSafely(path.join(folder, 'a.txt'), Buffer.from('newer'), 'a.txt', 'linux')).toThrow('Another program may have it open');
    expect(read('a.txt')).toBe(before);
    expect(readdirSync(folder)).toEqual(['a.txt']);
  });
});

describe('changeFiles', () => {
  const project = path.join(folder, 'project');
  const start = { 'spellseed.json': '{"a":1}', 'words.tsv': 'one', 'report.json': 'old' };
  const change = () => changeFiles(project, new Map([['spellseed.json', '{"a":2}'], ['patterns/ev.json', 'new'], ['words.tsv', 'two']]), ['report.json'], 'project', 'linux');

  function begin(): void {
    rmSync(project, { recursive: true, force: true });
    mkdirSync(project);
    for (const [name, content] of Object.entries(start)) writeFileSync(path.join(project, name), content);
  }

  it('changes all files', () => {
    begin();
    change();
    expect(readdirSync(project).sort()).toEqual(['patterns', 'spellseed.json', 'words.tsv']);
    expect([read('project/spellseed.json'), read('project/words.tsv'), read('project/patterns/ev.json')]).toEqual(['{"a":2}', 'two', 'new']);
  });

  it('changes none when one is locked, and names it', () => {
    begin();
    locked.names = [path.join('project', 'words.tsv')];
    expect(change).toThrow(`${path.join('project', 'words.tsv')} could not be written`);
    for (const [name, content] of Object.entries(start)) expect(read('project', name)).toBe(content);
    expect(existsSync(path.join(project, 'patterns/ev.json'))).toBe(false);
    expect(existsSync(path.join(project, '.spellseed-saving'))).toBe(false);
  });

  it('is finished later when it was interrupted after everything had been written', () => {
    begin();
    const saving = path.join(project, '.spellseed-saving');
    mkdirSync(saving);
    // The first file has been moved already.
    writeFileSync(path.join(project, 'spellseed.json'), '{"a":2}');
    writeFileSync(path.join(saving, '1'), 'two');
    writeFileSync(path.join(saving, 'plan.json'), JSON.stringify({ write: ['spellseed.json', 'words.tsv'], remove: ['report.json'] }));
    finishSaving(project, 'project', 'linux');
    expect(readdirSync(project).sort()).toEqual(['spellseed.json', 'words.tsv']);
    expect(read('project/words.tsv')).toBe('two');
  });

  it('forgets a save that was interrupted before that', () => {
    begin();
    mkdirSync(path.join(project, '.spellseed-saving'));
    writeFileSync(path.join(project, '.spellseed-saving/0'), '{"a":');
    finishSaving(project, 'project', 'linux');
    expect(read('project/spellseed.json')).toBe('{"a":1}');
  });

  it('refuses a plan that leads out of the project', () => {
    begin();
    mkdirSync(path.join(project, '.spellseed-saving'));
    writeFileSync(path.join(project, '.spellseed-saving/0'), 'x');
    writeFileSync(path.join(project, '.spellseed-saving/plan.json'), JSON.stringify({ write: ['../../evil'], remove: [] }));
    expect(() => finishSaving(project, 'project', 'linux')).toThrow('damaged');
  });
});

describe('two commands at the same time', () => {
  const accept = (open: OpenProject, word: string): OpenProject => ({
    ...open, project: { ...open.project, decisions: new Map([...open.project.decisions, [word, { word, verdict: 'yes' }]]) },
  });

  it.each(['twice', 'twice.spellseed'])('do not lose the answers of the other one (%s)', async (name) => {
    await cli(folder, ['new', name, '--language', 'yo']);
    const place = { folder, platform: process.platform } as Parameters<typeof openProject>[1];
    const [first, second] = [openProject(name, place), openProject(name, place)];
    saveProject(accept(first, 'ile'), place);
    expect(() => saveProject(accept(second, 'omo'), place)).toThrow('was changed by another program');
    saveProject(accept(openProject(name, place), 'omo'), place);
    expect([...openProject(name, place).project.decisions.keys()]).toEqual(['ile', 'omo']);
    // Nothing of the locks is left.
    expect(readdirSync(folder).filter((file) => file.includes('lock'))).toEqual([]);
    if (name === 'twice') expect(readdirSync(path.join(folder, name)).filter((file) => file.startsWith('.'))).toEqual([]);
  });

  it('wait for each other, but not for a program that was stopped long ago', () => {
    const lock = path.join(folder, 'some.lock');
    const inside = alone(lock, 'some', 'linux', () => existsSync(lock));
    expect([inside, existsSync(lock)]).toEqual([true, false]);
    writeFileSync(lock, '1');
    utimesSync(lock, new Date(0), new Date(0));
    expect(alone(lock, 'some', 'linux', () => 'done')).toBe('done');
    expect(() => alone(lock, 'some', 'linux', () => { throw new Error('mine'); })).toThrow('mine');
    expect(existsSync(lock)).toBe(false);
  });
});

describe('projects', () => {
  it('stay as they were when a command cannot save', async () => {
    put(folder, 'yo.txt', SAMPLES.yo);
    await cli(folder, ['new', 'yo', '--language', 'yo']);
    await cli(folder, ['add', 'yo', 'yo.txt']);
    const before = snapshot('yo');
    locked.names = ['words.tsv'];
    const { code, err } = await cli(folder, ['words', 'yo', '--accept', '-'], { stdin: 'pàtàkì' });
    expect(code).toBe(3);
    expect(err.replace(/\s+/g, ' ')).toContain(`${path.join('yo', 'words.tsv')} could not be written. Another program may have it open`);
    expect(snapshot('yo')).toEqual(before);
  });

  it('are not made half when a folder cannot be written', async () => {
    locked.names = ['spellseed.json'];
    expect((await cli(folder, ['example', 'halfway'])).code).toBe(3);
    expect(existsSync(path.join(folder, 'halfway'))).toBe(false);
  });

  it('never replace anything of somebody else', async () => {
    mkdirSync(path.join(folder, 'mine'));
    put(folder, 'mine/letter.txt', 'dear');
    put(folder, 'one.spellseed', 'something');
    for (const [target, message] of [['mine', 'has other files in it'], ['one.spellseed', 'exists already'], ['yo', 'There is a project'], ['mine/letter.txt', 'is a file'], ['con', 'Windows keeps for itself'], ['aux.spellseed', 'Windows keeps for itself']] as const) {
      const { code, err } = await cli(folder, ['example', target]);
      expect([target, code, err.replace(/\s+/g, ' ')]).toEqual([target, 2, expect.stringContaining(message)]);
    }
    expect(read('mine/letter.txt')).toBe('dear');
    expect(read('one.spellseed')).toBe('something');
    expect((await cli(folder, ['example', 'one.spellseed', '--force'])).code).toBe(0);
    expect((await data(folder, ['status', 'one.spellseed'])).texts).toHaveLength(6);
  });

  it('can be made in a new git repository, where only hidden files are', async () => {
    mkdirSync(path.join(folder, 'repo/.git'), { recursive: true });
    expect((await cli(folder, ['example', 'repo'])).code).toBe(0);
  });

  it.skipIf(!canLink)('are not read through links that lead out of them', async () => {
    await cli(folder, ['copy', 'yo', 'trap']);
    put(folder, 'secret.tsv', 'word\tverdict\nsecret\tyes\n');
    rmSync(path.join(folder, 'trap/words.tsv'));
    symlinkSync(path.join(folder, 'secret.tsv'), path.join(folder, 'trap/words.tsv'));
    const { code, err } = await cli(folder, ['status', 'trap']);
    expect(code).toBe(3);
    expect(err.replace(/\s+/g, ' ')).toContain('is a link to a file outside of the project');
  });

  it('keep files that do not belong to them', async () => {
    put(folder, 'yo/texts/notes.txt', 'my notes');
    put(folder, 'yo/README.md', 'about');
    await cli(folder, ['words', 'yo', '--accept', '-'], { stdin: 'pàtàkì' });
    expect([read('yo/texts/notes.txt'), read('yo/README.md')]).toEqual(['my notes', 'about']);
  });
});
