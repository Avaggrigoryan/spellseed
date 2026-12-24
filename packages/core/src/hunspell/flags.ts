/** Flags in the dictionaries we write. Numbers up to this one belong to patterns. */
export const LAST_PATTERN_FLAG = 60_000;
export const NO_SUGGEST = 60_001;
export const FORBIDDEN = 60_002;
/**
 * Marks capitalised spellings of words that are in the list anyway, written down because Hunspell cannot work them
 * out. The directive is SUBSTANDARD, which to Hunspell means: accept, but do not search for suggestions here.
 */
export const CAPITALS = 60_003;
