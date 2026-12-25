import { batch, signal } from '@preact/signals';
import { describe, expect, it, vi } from 'vitest';
import { live } from '../src/state/live.ts';
import { deferred, settle } from './helpers.ts';

describe('live', () => {
  it('answers again when the question changes, but never piles up work', async () => {
    const question = signal<number | null>(1);
    const gates = [deferred<string>(), deferred<string>()];
    const answer = vi.fn((_: number) => gates[answer.mock.calls.length - 1]!.promise);
    const now = live(() => question.value, answer);
    expect(now.busy.value).toBe(true);
    question.value = 2;
    question.value = 3;
    expect(answer).toHaveBeenCalledTimes(1);
    gates[0]!.resolve('one');
    await settle();
    // The outdated answer is better than none.
    expect(now.value.value).toBe('one');
    expect(answer.mock.calls).toEqual([[1], [3]]);
    gates[1]!.resolve('three');
    await settle();
    expect([now.value.value, now.busy.value]).toEqual(['three', false]);
    now.stop();
  });

  it('knows whether another answer is to come, also before anybody else could', async () => {
    const question = signal<number | null>(1);
    const now = live(() => question.value, async (at) => {
      if (at === 3) throw new Error('No memory left');
      return at;
    });
    expect(now.isLatest()).toBe(false);
    await settle();
    expect(now.isLatest()).toBe(true);
    batch(() => {
      question.value = 2;
      expect([now.busy.value, now.isLatest()]).toEqual([false, false]);
    });
    expect([now.busy.value, now.isLatest()]).toEqual([true, false]);
    for (const at of [3, null, 4]) {
      await settle();
      expect(now.isLatest()).toBe(true);
      question.value = at;
      // Without a question there is nothing to wait for.
      expect(now.isLatest()).toBe(at === null);
    }
    now.stop();
  });

  it('keeps the last answer when the next one fails, and recovers', async () => {
    const question = signal(1);
    const now = live(() => question.value, async (at) => {
      if (at === 2) throw new Error('No memory left');
      return at;
    });
    await settle();
    question.value = 2;
    await settle();
    expect([now.value.value, now.error.value?.message, now.busy.value]).toEqual([1, 'No memory left', false]);
    question.value = 3;
    await settle();
    expect([now.value.value, now.error.value]).toEqual([3, null]);
    now.stop();
  });

  it('forgets the answer when there is nothing to ask', async () => {
    const question = signal<number | null>(1);
    const now = live(() => question.value, async (at) => at);
    await settle();
    question.value = null;
    await settle();
    expect(now.value.value).toBeUndefined();
    now.stop();
  });

  it('is quiet once stopped', async () => {
    const question = signal(1);
    const answer = vi.fn(async (at: number) => at);
    const now = live(() => question.value, answer);
    now.stop();
    question.value = 2;
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(now.value.value).toBeUndefined();
  });
});
