import { expect, test } from 'vitest';
import { createEngine } from '@spellseed/engine';
import { withRightCounts } from '../src/judge.ts';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const dic = bytes('2\ntalu/AB\nkapa/B\n');
const aff = (promised: number): string => `SET UTF-8\r\n\r\nSFX A Y ${promised}\r\nSFX A 0 r .\r\nSFX A 0 n .\r\nSFX A 0 š .\r\n\r\nSFX B Y 1\r\nSFX B 0 m .\r\n`;

test('a number of rules that is too small loses endings, and is corrected', async () => {
  const corrected = withRightCounts(bytes(aff(2)), dic)!;
  expect(new TextDecoder().decode(corrected)).toBe(aff(3));
  const [before, after] = [await createEngine(bytes(aff(2)), dic), await createEngine(corrected, dic)];
  const words = ['talur', 'talun', 'taluš', 'talum', 'kapam'];
  expect(words.every((word) => before.check(word))).toBe(false);
  expect(words.every((word) => after.check(word))).toBe(true);
  before.dispose();
  after.dispose();
});

test('a dictionary with right numbers is left alone', () => {
  expect(withRightCounts(bytes(aff(3)), dic)).toBeNull();
});
