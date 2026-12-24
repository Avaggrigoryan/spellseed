import { decodeEntities } from './entities.ts';
import { tagEnd, tagName } from './markup.ts';

export interface XmlHandler {
  /** `attributes` is everything between the name and the end of the tag. */
  open(name: string, attributes: string): void;
  close(name: string): void;
  text(text: string): void;
}

/**
 * Walks through an XML document from front to back. It is forgiving about errors, and it knows no
 * entities but the built-in ones: whatever a DOCTYPE declares is skipped, so nothing can expand or
 * be fetched.
 */
export function readXml(source: string, handler: XmlHandler): void {
  let i = 0;
  while (i < source.length) {
    const start = source.indexOf('<', i);
    const textEnd = start < 0 ? source.length : start;
    if (textEnd > i) handler.text(decodeEntities(source.slice(i, textEnd)));
    if (start < 0) return;

    if (source.startsWith('<!--', start)) i = after(source, '-->', start);
    else if (source.startsWith('<![CDATA[', start)) {
      i = after(source, ']]>', start);
      handler.text(source.slice(start + 9, i === source.length ? i : i - 3));
    } else if (source.startsWith('<?', start)) i = after(source, '?>', start);
    else if (source.startsWith('<!', start)) i = afterDoctype(source, start);
    else {
      const end = tagEnd(source, start + 1);
      if (end < 0) return;
      const tag = source.slice(start + 1, end);
      const name = tagName(tag);
      if (tag.startsWith('/')) handler.close(name);
      else {
        handler.open(name, tag.slice(name.length));
        if (tag.endsWith('/')) handler.close(name);
      }
      i = end + 1;
    }
  }
}

/** Index just past the next `mark`, or the end of the document when it never comes. */
function after(source: string, mark: string, from: number): number {
  const at = source.indexOf(mark, from);
  return at < 0 ? source.length : at + mark.length;
}

function afterDoctype(source: string, start: number): number {
  const close = source.indexOf('>', start);
  if (close < 0) return source.length;
  // Only as far as the ">", so that many short declarations do not each search the whole document.
  const bracket = source.slice(start, close).indexOf('[');
  if (bracket < 0) return close + 1;
  const end = /\]\s*>/g;
  end.lastIndex = start + bracket;
  return end.exec(source) === null ? source.length : end.lastIndex;
}

/** The prefix a document has bound to a namespace, found by a characteristic part of its address. */
export function namespacePrefix(source: string, address: RegExp, usual: string): string {
  // Declarations stand on the root element; the start of the file is enough.
  for (const [, prefix, value] of source.slice(0, 20_000).matchAll(/\sxmlns:([\w.-]+)\s*=\s*["']([^"']*)["']/g)) {
    if (address.test(value!)) return prefix!;
  }
  return usual;
}
