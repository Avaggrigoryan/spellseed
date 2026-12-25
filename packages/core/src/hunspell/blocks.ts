import type { HunspellModel } from './format.ts';

/** Rules or table rows that must follow their announcement without a gap, and in the number it gives. */
export interface Block {
  /** "SFX A", "REP". */
  name: string;
  isTable: boolean;
  declared: number | null;
  /** Index of the line with the announcement, or of the first row where there is no announcement. */
  line: number;
  /** Indexes of the lines that belong to it, in order. */
  rows: number[];
}

/** In the order of the affix file. */
export function blocksOf({ affixes, tables }: HunspellModel): Block[] {
  const rules = affixes.map(({ kind, flag, declared, line, rules: rows }) => ({
    name: `${kind} ${flag}`, isTable: false, declared, line, rows: rows.map((rule) => rule.line),
  }));
  const rows = [...tables].map(([name, table]) => ({
    name, isTable: true, declared: table.declared, line: table.line, rows: table.rows.map(({ line }) => line),
  }));
  return [...rules, ...rows].sort((a, b) => a.line - b.line);
}

export function hasAnnouncement({ line, rows }: Block): boolean {
  return rows[0] !== line;
}

/** The first line that stands in the way: something else between the announcement and the last row. */
export function firstGap(block: Block): number | undefined {
  const start = block.line + (hasAnnouncement(block) ? 1 : 0);
  const at = block.rows.findIndex((row, i) => row !== start + i);
  return at < 0 ? undefined : start + at;
}
