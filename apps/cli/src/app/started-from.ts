import { fstatSync, statSync } from 'node:fs';

/** A person with a terminal wants to read the help, somebody who clicked on the program wants the app. */
export type StartedFrom = 'terminal' | 'desktop' | 'unknown';

export interface Circumstances {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  /** Whether standard output goes to a terminal. */
  showsText: boolean;
  /** Windows: how many programs share our console, or null when Windows would not say. */
  sharedBy: number | null;
  /** Linux: input and output lead nowhere, which is how desktops start programs. */
  isDetached: boolean;
}

export function startedFrom({ platform, env, showsText, sharedBy, isDetached }: Circumstances): StartedFrom {
  if (platform === 'win32') {
    if (!showsText) return 'terminal';
    if (sharedBy === null) return 'unknown';
    // Windows made this console for us alone. In cmd.exe or PowerShell, the shell is in the list too.
    return sharedBy === 1 ? 'desktop' : 'terminal';
  }
  const hasDesktop = Boolean(env['DISPLAY'] || env['WAYLAND_DISPLAY']);
  return platform === 'linux' && isDetached && hasDesktop ? 'desktop' : 'terminal';
}

/** True when nothing can be typed in and nobody would see what is printed. Pipes and files belong to scripts. */
export function isDetached(): boolean {
  try {
    const nothing = statSync('/dev/null').rdev;
    const leadsNowhere = (stream: number): boolean => {
      const stats = fstatSync(stream);
      return stats.isSocket() || (stats.isCharacterDevice() && stats.rdev === nothing);
    };
    return !fstatSync(0).isSocket() && leadsNowhere(0) && leadsNowhere(1) && leadsNowhere(2);
  } catch {
    return false;
  }
}
