import { spawn } from 'node:child_process';
import type { Surroundings } from '../surroundings.ts';

/** Asks the system to open an address. Whether a browser comes up is not known: the systems do not say. */
export function openBrowser(address: string, { platform, env }: Pick<Surroundings, 'platform' | 'env'>): void {
  // Without a desktop, xdg-open would start a browser for text terminals in the middle of our output.
  if (platform !== 'win32' && platform !== 'darwin' && !env['DISPLAY'] && !env['WAYLAND_DISPLAY']) return;
  const [program, ...args] = platform === 'win32' ? ['cmd.exe', '/d', '/c', 'start', '""', address]
    : platform === 'darwin' ? ['open', address]
      : ['xdg-open', address];
  const child = spawn(program!, args, { stdio: 'ignore', detached: platform !== 'win32', windowsHide: true, windowsVerbatimArguments: true });
  child.once('error', () => {});
  child.unref();
}
