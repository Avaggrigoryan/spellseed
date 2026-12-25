import { createEngine, type Engine } from '@spellseed/engine';

interface Files {
  aff: string;
  dic: string;
}

let open: { files: Files; engine: Engine } | undefined;

/**
 * Asks real Hunspell about a dictionary. The last one stays open: opening takes far longer than looking up a word.
 * A dictionary is known by its object, so hand over the same one as long as it has not changed.
 */
export async function askHunspell<T>(files: Files, ask: (engine: Engine) => T): Promise<T> {
  if (open?.files !== files) {
    // First the old one: two large dictionaries at once may not fit into the memory of a phone.
    open?.engine.dispose();
    open = undefined;
    open = { files, engine: await createEngine(files.aff, files.dic) };
  }
  try {
    return ask(open.engine);
  } catch (error) {
    // Something is wrong with this one: the next question gets a new engine.
    open.engine.dispose();
    open = undefined;
    throw error;
  }
}
