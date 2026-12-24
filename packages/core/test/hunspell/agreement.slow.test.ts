import { expect, it } from 'vitest';
import { judgeMany } from './judges.ts';

it('Hunspell, the checker and the definition agree on millions of words', { timeout: 180_000 }, async () => {
  const { problems, asked } = await judgeMany(10_000, 3000);
  expect(problems).toEqual([]);
  expect(asked).toBeGreaterThan(2_000_000);
});
