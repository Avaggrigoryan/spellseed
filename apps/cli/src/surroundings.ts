import type { Assets } from './assets.ts';
import type { Stream } from './terminal.ts';

/** Everything a command needs from the outside, so that tests can bring their own. */
export interface Surroundings {
  out: Stream;
  err: Stream;
  /** Everything that is piped in. */
  input(): Uint8Array;
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
  /** The folder that relative paths start from. */
  folder: string;
  assets: Assets;
}
