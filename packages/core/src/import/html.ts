import { decodeEntities } from './entities.ts';
import { tagEnd, tagName } from './markup.ts';

/** Elements that begin and end a line of text. Everything not listed here can stand inside a word. */
const BLOCKS = new Set(
  ('address article aside blockquote body caption center dd details dialog dir div dl dt fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html legend li main menu nav ol optgroup option p pre search ' +
    'section select summary table tbody td tfoot th thead title tr ul').split(' '),
);

/** Elements whose content is not text for readers. */
const LEFT_OUT = new Set(['script', 'style', 'template', 'noscript', 'svg', 'math', 'object']);

/** In these, "<" means nothing until the closing tag. */
const RAW = new Set(['script', 'style']);

/** A raised number is a note mark: without this, "word¹" would turn into "word1". */
const NOTE_MARK = /^[\s\d*†‡§,()[\]]*$/;

export interface HtmlText {
  title: string;
  text: string;
}

/** The text a reader would see, one line per paragraph, heading, list item or table cell. */
export function htmlToText(source: string): HtmlText {
  const parts: string[] = [];
  let title = '';
  let preformatted = 0;
  /** Where in `parts` the open title or raised text began, or -1. */
  let titleStart = -1;
  let noteStart = -1;
  /** The left-out element we are in, and how many of the same name are open. */
  let leftOut = '';
  let depth = 0;
  /** Set once a quote is never closed; from then on quotes are taken for plain characters. */
  let brokenQuotes = false;

  const addText = (raw: string) => {
    if (depth > 0) return;
    const text = decodeEntities(raw);
    parts.push(preformatted > 0 ? text : text.replace(/\s+/g, ' '));
  };

  const open = (name: string, selfClosing: boolean) => {
    if (depth > 0) {
      if (name === leftOut && !selfClosing) depth++;
      return;
    }
    if (LEFT_OUT.has(name) && !selfClosing) {
      leftOut = name;
      depth = 1;
    } else if (name === 'br' || BLOCKS.has(name)) parts.push('\n');
    if (name === 'pre') preformatted++;
    if (name === 'title' && title === '') titleStart = parts.length;
    if (name === 'sup') noteStart = parts.length;
  };

  const close = (name: string) => {
    if (depth > 0) {
      if (name === leftOut) depth--;
      return;
    }
    if (name === 'title' && titleStart >= 0) {
      // It names the page; readers do not see it as part of the text.
      title = parts.splice(titleStart).join('').replace(/\s+/g, ' ').trim();
      titleStart = -1;
    }
    if (name === 'sup' && noteStart >= 0) {
      if (NOTE_MARK.test(parts.slice(noteStart).join(''))) parts.length = noteStart;
      noteStart = -1;
    }
    if (name === 'pre' && preformatted > 0) preformatted--;
    if (BLOCKS.has(name)) parts.push('\n');
  };

  let i = 0;
  while (i < source.length) {
    const start = source.indexOf('<', i);
    if (start < 0) {
      addText(source.slice(i));
      break;
    }
    addText(source.slice(i, start));

    if (source.startsWith('<!--', start)) {
      const end = source.indexOf('-->', start + 4);
      if (end < 0) break;
      i = end + 3;
    } else if (/[a-z/!?]/i.test(source[start + 1] ?? '')) {
      let end = brokenQuotes ? -1 : tagEnd(source, start + 1);
      if (end < 0) {
        brokenQuotes = true;
        end = source.indexOf('>', start);
      }
      if (end < 0) {
        // No tag is ever closed again, so the rest is text.
        addText(source.slice(start));
        break;
      }
      const tag = source.slice(start + 1, end);
      const name = tagName(tag).toLowerCase();
      i = end + 1;
      if (tag.startsWith('/')) close(name);
      else if (!tag.startsWith('!') && !tag.startsWith('?')) {
        open(name, tag.endsWith('/'));
        if (RAW.has(name) && !tag.endsWith('/')) {
          const finish = new RegExp(`</${name}`, 'gi');
          finish.lastIndex = i;
          const closing = finish.exec(source);
          if (closing === null) break;
          i = closing.index;
        }
      }
    } else {
      addText('<');
      i = start + 1;
    }
  }
  return { title, text: tidyLines(parts.join('')) };
}

/** No blanks around lines, and never more than one empty line in a row. */
export function tidyLines(text: string): string {
  const lines = text.split('\n').map((line) => line.trim());
  return lines.filter((line, index) => line !== '' || (index > 0 && lines[index - 1] !== '')).join('\n').trim();
}

/** The encoding a page names in its first lines, for pages that are not Unicode. */
export function declaredEncoding(bytes: Uint8Array): string | undefined {
  const start = new TextDecoder('windows-1252').decode(bytes.subarray(0, 2048));
  return /<(?:meta\b[^>]*\bcharset|\?xml\b[^>]*\bencoding)\s*=\s*["']?\s*([\w:.-]+)/i.exec(start)?.[1];
}
