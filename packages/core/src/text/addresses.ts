/**
 * Finds the parts of a text that are addresses and not words: web addresses, e-mail, @names, #tags,
 * file names and paths.
 */

/** Endings that mark "name.ending" as a site or a file even without www or a slash. */
const ENDINGS =
  'com|org|net|info|edu|gov|int|html?|php|aspx?|pdf|docx?|odt|rtf|txt|xlsx?|ods|csv|tsv|pptx?|odp|jpe?g|png|gif|svg|webp|tiff?|mp[34]|wav|ogg|zip|json|xml|epub';
/** Not "Com": in "a casa.Com isso" a space is missing, and Com starts a sentence. */
const NAME_ENDINGS = `${ENDINGS}|${ENDINGS.toUpperCase()}`;

/** Cheap test for the places worth a closer look. Text without any of these is passed over quickly. */
const TRIGGER = new RegExp(`[@#/\\\\]|\\.(?:${NAME_ENDINGS})(?![\\p{L}\\p{M}\\p{N}])`, 'gu');

/** None of these is ever part of a bare address in running text. */
const LIMIT = /[\s<>"«»“”„‟‹›()[\]{}|,;،؛、。]/;
/** A web address may contain brackets, commas and semicolons. */
const WEB_LIMIT = /[\s<>"«»“”„‟]/;

const LEADING = /^[.…!?¡¿'‘’‚*_=~–—-]+(?=[\p{L}\p{N}@#])/u;
const TRAILING = /[\p{Sentence_Terminal}\p{Pe}\p{Pf}…,;:'’*_–—]$/u;

const WEB = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|data:[a-z]+\/)/i;
const NAME_OR_TAG = /^[@#][\p{L}\p{N}_]/u;
/** Also catches "amig@s": not an address, but not a spelling a dictionary could hold either. */
const E_MAIL = /[\p{L}\p{N}_]@[\p{L}\p{N}]/u;
const ROOTED_PATH = /^(?:[a-z]:[\\/]|\\\\[^\\]|(?:~|\.\.?)[\\/][^\\/]|[\\/][^\\/]+[\\/][\p{L}\p{N}._-])/iu;
const SITE_AND_PATH = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}[\\/]/i;
const FOLDER_AND_FILE = /[\\/][^\\/]*\.(?:[a-z][a-z0-9]{0,4}|[A-Z][A-Z0-9]{0,4})$/;
/** Paths with spaces in them fall apart into pieces like this one. */
const BACKSLASH_INSIDE = /[\p{L}\p{N}]\\[\p{L}\p{N}]/u;
const FILE_OR_SITE = new RegExp(`^[\\p{L}\\p{M}\\p{N}._-]+\\.(?:${NAME_ENDINGS})$`, 'u');

function isAddress(piece: string): boolean {
  return (
    NAME_OR_TAG.test(piece) ||
    E_MAIL.test(piece) ||
    ROOTED_PATH.test(piece) ||
    SITE_AND_PATH.test(piece) ||
    FOLDER_AND_FILE.test(piece) ||
    BACKSLASH_INSIDE.test(piece) ||
    FILE_OR_SITE.test(piece)
  );
}

/** Start and end of every address, as one flat list in order: start, end, start, end, … */
export function findAddresses(text: string): number[] {
  const found: number[] = [];
  /** Everything before this has been judged, so no character is looked at more than a few times. */
  let done = 0;
  TRIGGER.lastIndex = 0;
  for (let hit = TRIGGER.exec(text); hit !== null; hit = TRIGGER.exec(text)) {
    let start = hit.index;
    while (start > done && !LIMIT.test(text[start - 1]!)) start--;
    let end = hit.index + 1;
    while (end < text.length && !LIMIT.test(text[end]!)) end++;
    done = end;

    let piece = text.slice(start, end);
    const lead = LEADING.exec(piece)?.[0].length ?? 0;
    piece = piece.slice(lead);
    start += lead;

    // "source:https://…" is one piece; the address starts at the scheme.
    let scheme = piece.indexOf('://');
    if (scheme > 0) {
      while (scheme > 0 && /[a-z0-9+.-]/i.test(piece[scheme - 1]!)) scheme--;
      start += scheme;
      piece = piece.slice(scheme);
    }
    const web = WEB.test(piece);
    if (web) while (done < text.length && !WEB_LIMIT.test(text[done]!)) done++;
    end = done;
    while (end > start && TRAILING.test(text[end - 1]!)) end--;
    if (web || isAddress(text.slice(start, end))) found.push(start, end);
    TRIGGER.lastIndex = done;
  }
  return found;
}
