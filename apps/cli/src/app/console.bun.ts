import { dlopen } from 'bun:ffi';

/** How many programs share the console window of this one, or null when Windows cannot be asked. */
export function programsInConsole(): number | null {
  try {
    const { symbols, close } = dlopen('kernel32.dll', { GetConsoleProcessList: { args: ['ptr', 'u32'], returns: 'u32' } });
    const ids = new Uint32Array(16);
    const count = symbols.GetConsoleProcessList(ids, ids.length);
    close();
    return count;
  } catch {
    return null;
  }
}
