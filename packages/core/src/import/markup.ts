/** What reading HTML and reading XML have in common. */

/**
 * Index of the ">" that closes the tag opened at `start`, skipping any inside quoted attribute
 * values; -1 when the tag is never closed.
 */
export function tagEnd(source: string, start: number): number {
  const stop = /["'>]/g;
  stop.lastIndex = start;
  for (let hit = stop.exec(source); hit !== null; hit = stop.exec(source)) {
    if (hit[0] === '>') return hit.index;
    const close = source.indexOf(hit[0], hit.index + 1);
    if (close < 0) return -1;
    stop.lastIndex = close + 1;
  }
  return -1;
}

/** Name of the tag whose text (without angle brackets) is given: "w:p" for "w:p w:rsidR='1'/". */
export function tagName(tag: string): string {
  return /^\/?\s*([^\s/>]+)/.exec(tag)?.[1] ?? '';
}
