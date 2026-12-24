import { ProjectError } from './errors.ts';

/**
 * Tables that a person can open in a spreadsheet and git can merge line by line.
 * The first line names the columns. Backslash escapes keep every value on its line.
 */

const ESCAPES: Record<string, string> = { '\\': '\\\\', '\t': '\\t', '\n': '\\n', '\r': '\\r' };

function escapeCell(value: string): string {
  const escaped = value.replace(/[\\\t\n\r]/g, (c) => ESCAPES[c]!);
  // A cell that starts like a formula would be run by a spreadsheet, and a quote would swallow the
  // lines after it. The backslash turns both into plain text and is taken off again when reading.
  return /^["=+\-@]/.test(escaped) ? `\\${escaped}` : escaped;
}

function unescapeCell(cell: string): string {
  if (!cell.includes('\\')) return cell;
  return cell.replace(/\\([\s\S])/g, (_, c: string) => (c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : c));
}

/** Empty cells at the end of a line are left out, because editors strip trailing tabs anyway. */
export function writeTable(columns: readonly string[], rows: Iterable<readonly string[]>): string {
  const lines = [columns.join('\t')];
  for (const row of rows) lines.push(row.map(escapeCell).join('\t').replace(/\t+$/, ''));
  return lines.join('\n') + '\n';
}

export interface TableRow {
  /** Counted from 1, the header included. */
  line: number;
  /** One value per column of the header; "" for cells that are not there. */
  cells: string[];
}

export interface Table {
  columns: string[];
  rows: TableRow[];
}

/** Stops with a clear message when git left both versions of a passage in a file. */
export function refuseConflictMarkers(text: string, path: string): void {
  const marker = /^(?:<{7}|>{7})(?: |$)/m.exec(text);
  if (marker === null) return;
  const line = text.slice(0, marker.index).split('\n').length;
  throw new ProjectError('git-conflict', 'git left two versions here. Settle the merge first.', path, line);
}

export function readTable(text: string, path: string, required: readonly string[]): Table {
  refuseConflictMarkers(text, path);
  const lines = text.replace(/^\uFEFF/, '').split('\n');
  const strip = (line: string): string => (line.endsWith('\r') ? line.slice(0, -1) : line);

  const columns = strip(lines[0]!).replace(/\t+$/, '').split('\t');
  for (const name of required) {
    if (!columns.includes(name)) {
      throw new ProjectError('bad-table', `the first line has to name the column "${name}".`, path, 1);
    }
  }
  if (new Set(columns).size !== columns.length) {
    throw new ProjectError('bad-table', 'a column is named twice.', path, 1);
  }

  const rows: TableRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = strip(lines[i]!);
    if (line === '') continue;
    const cells = line.split('\t').map(unescapeCell);
    while (cells.length > columns.length && cells.at(-1) === '') cells.pop();
    if (cells.length > columns.length) {
      throw new ProjectError('bad-table', `there are more cells than columns (${columns.length}).`, path, i + 1);
    }
    while (cells.length < columns.length) cells.push('');
    rows.push({ line: i + 1, cells });
  }
  return { columns, rows };
}
