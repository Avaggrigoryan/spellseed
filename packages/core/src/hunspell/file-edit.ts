import type { HunspellFile } from './format.ts';

/** Changes lines of a file and leaves the bytes of all others alone. */
export class FileEdit {
  readonly #file: HunspellFile;
  readonly #changes = new Map<number, Uint8Array | null>();
  /** New lines, by the line they stand before. */
  readonly #inserted = new Map<number, Uint8Array[]>();
  #dropsByteOrderMark = false;

  constructor(file: HunspellFile) {
    this.#file = file;
  }

  get isChanged(): boolean {
    return this.#changes.size > 0 || this.#inserted.size > 0 || this.#dropsByteOrderMark;
  }

  replace(line: number, content: Uint8Array): void {
    this.#changes.set(line, content);
  }

  remove(line: number): void {
    this.#changes.set(line, null);
  }

  insert(before: number, content: Uint8Array): void {
    const others = this.#inserted.get(before);
    if (others) others.push(content);
    else this.#inserted.set(before, [content]);
  }

  insertFirst(content: Uint8Array): void {
    this.#inserted.set(0, [content, ...(this.#inserted.get(0) ?? [])]);
  }

  append(content: Uint8Array): void {
    this.insert(this.#file.lines.length, content);
  }

  /** The bytes of a line, without its end and without a byte-order mark. */
  bytesOf(line: number): Uint8Array {
    const { bytes, starts, hasByteOrderMark } = this.#file;
    const old = bytes.subarray(starts[line]! + (line === 0 && hasByteOrderMark ? 3 : 0), starts[line + 1]);
    return old.subarray(0, trimmedLength(old));
  }

  dropByteOrderMark(): void {
    this.#dropsByteOrderMark = this.#file.hasByteOrderMark;
  }

  finish(): Uint8Array {
    const { bytes, starts, lines, hasByteOrderMark } = this.#file;
    if (!this.isChanged) return bytes;
    const hasCarriageReturns = bytes[starts[1]! - 2] === 13;
    const lineEnd = hasCarriageReturns ? [13, 10] : [10];
    const parts: ArrayLike<number>[] = [];
    let last: number | undefined = 10;
    const push = (part: ArrayLike<number>) => {
      if (part.length === 0) return;
      parts.push(part);
      last = part[part.length - 1];
    };
    if (hasByteOrderMark && !this.#dropsByteOrderMark) parts.push(bytes.subarray(0, 3));
    for (let line = 0; line <= lines.length; line++) {
      for (const content of this.#inserted.get(line) ?? []) {
        // The last line of the file may lack its end.
        if (last !== 10) push(lineEnd);
        push(content);
        push(lineEnd);
      }
      if (line === lines.length) break;
      const start = starts[line]! + (line === 0 && hasByteOrderMark ? 3 : 0);
      const old = bytes.subarray(start, starts[line + 1]);
      const change = this.#changes.get(line);
      if (change === undefined) push(old);
      else if (change !== null) {
        push(change);
        push(old.subarray(trimmedLength(old)));
      }
    }
    const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let at = 0;
    for (const part of parts) {
      result.set(part, at);
      at += part.length;
    }
    return result;
  }
}

/** Without the line end. */
function trimmedLength(line: Uint8Array): number {
  if (line.at(-1) !== 10) return line.length;
  return line.at(-2) === 13 ? line.length - 2 : line.length - 1;
}
