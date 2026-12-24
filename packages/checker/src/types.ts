/** A spell checker for exactly the Hunspell subset that Spellseed writes. */
export interface Checker {
  check(word: string): boolean;
  suggest(word: string, max?: number): string[];
}
