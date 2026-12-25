import { createEngine, type Engine } from '@spellseed/engine';

export interface Files {
  aff: string | Uint8Array;
  dic: string | Uint8Array;
}

interface Opened {
  files: Files;
  engine: Engine;
}

/** The last one asked comes last. */
let open: Opened[] = [];

/** Two dictionaries together may be this large and stay open. More may not fit into the memory of a phone. */
const LARGEST_PAIR = 12_000_000;

const sizeOf = ({ aff, dic }: Files) => aff.length + dic.length;

function close(one: Opened): void {
  one.engine.dispose();
  open = open.filter((other) => other !== one);
}

/**
 * Asks real Hunspell about a dictionary. The last ones stay open: opening takes far longer than looking up a word.
 * A dictionary is known by its object, so hand over the same one as long as it has not changed.
 */
export async function askHunspell<T>(files: Files, ask: (engine: Engine) => T): Promise<T> {
  let one = open.find((other) => other.files === files);
  if (!one) {
    // Room first, then the new one.
    while (open.length > 1 || (open[0] && sizeOf(open[0].files) + sizeOf(files) > LARGEST_PAIR)) close(open[0]!);
    one = { files, engine: await createEngine(files.aff, files.dic) };
  }
  open = [...open.filter((other) => other !== one), one];
  try {
    return ask(one.engine);
  } catch (error) {
    // Something is wrong with this one: the next question gets a new engine.
    close(one);
    throw error;
  }
}
