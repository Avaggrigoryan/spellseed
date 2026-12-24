import type { Claims } from './store.ts';

/** One tab per project, through the browser's locks. The tab that opened it last has it. */
export function browserClaims(locks: LockManager | undefined = globalThis.navigator?.locks): Claims {
  let release: (() => void) | null = null;
  return {
    claim(id, onLost) {
      release?.();
      // Only missing on pages served without encryption from another computer.
      if (!locks) return;
      let mine = () => {};
      const held = new Promise<void>((resolve) => {
        mine = resolve;
      });
      release = mine;
      // Rejects when the lock is stolen. By ourselves, if we open the same project again: that is no loss.
      locks.request(`spellseed:${id}`, { steal: true }, () => held).catch(() => {
        if (release === mine) onLost();
      });
    },
    release() {
      release?.();
      release = null;
    },
  };
}
