/** Files that Bun puts into the program. At run time, each is a path that can be read. */
declare module '*.zip' {
  const file: string;
  export default file;
}

declare module '*.wasm' {
  const file: string;
  export default file;
}

/** The one function of Bun that is used, so that its types need not be installed. */
declare module 'bun:ffi' {
  interface Signature {
    args: readonly string[];
    returns: string;
  }

  export function dlopen<T extends Record<string, Signature>>(library: string, symbols: T): {
    symbols: Record<keyof T, (...args: unknown[]) => number>;
    close(): void;
  };
}
