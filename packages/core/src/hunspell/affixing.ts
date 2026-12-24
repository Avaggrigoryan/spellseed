import { flagOf, type AffixGroup, type AffixRule, type DictionaryEntry, type HunspellModel } from './format.ts';

/** The characters a condition such as "[^aeiou]y" asks for, as one regular expression for each. */
export function conditionParts(condition: string): string[] {
  if (condition === '.') return [];
  return Array.from(condition.matchAll(/\[(\^?)([^\]]*)\]|./gsu), ([one, not = '', list]) => {
    if (list !== undefined) return list === '' ? '[^]' : `[${not}${escaped(list)}]`;
    return one === '.' ? '[^]' : `[${escaped(one)}]`;
  });
}

function escaped(chars: string): string {
  return Array.from(chars, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`).join('');
}

interface UsableRule extends AffixRule {
  kind: 'PFX' | 'SFX';
  flag: string;
  cross: boolean;
  /** Matches the words that meet the condition. */
  fits: RegExp;
}

/** What can be done with a dictionary's affix rules: making forms, and finding out what a form was made from. */
export class Affixing {
  readonly #byFlag = new Map<string, UsableRule[]>();
  /** By kind and added letters. */
  readonly #byEnding = new Map<string, UsableRule[]>();
  /** The same, but only rules whose result may take further affixes. */
  readonly #continuing = new Map<string, UsableRule[]>();
  /** Flags that some rule passes on to its result. */
  readonly #passedOn = new Set<string>();
  readonly #entries = new Map<string, DictionaryEntry[]>();
  readonly #conditions = new Map<string, RegExp>();
  readonly #fullStrip: boolean;
  readonly #needsAffix: string | undefined;
  readonly #circumfix: string | undefined;

  constructor(model: HunspellModel) {
    const { settings, affixes, entries } = model;
    this.#fullStrip = settings.has('FULLSTRIP');
    this.#needsAffix = flagOf(model, 'NEEDAFFIX') ?? flagOf(model, 'PSEUDOROOT');
    this.#circumfix = flagOf(model, 'CIRCUMFIX');
    for (const group of affixes) for (const rule of group.rules) this.#addRule(group, rule);
    for (const entry of entries) push(this.#entries, entry.word, entry);
  }

  #addRule({ kind, flag, cross }: AffixGroup, rule: AffixRule): void {
    // A condition is tested at the end that the affix goes to.
    const condition = kind + rule.condition;
    let fits = this.#conditions.get(condition);
    if (!fits) {
      const parts = conditionParts(rule.condition).join('');
      fits = new RegExp(kind === 'SFX' ? `${parts}$` : `^${parts}`, 'u');
      this.#conditions.set(condition, fits);
    }
    const usable: UsableRule = { ...rule, kind, flag, cross, fits };
    push(this.#byFlag, flag, usable);
    push(this.#byEnding, kind + rule.add, usable);
    if (rule.flags.length > 0) push(this.#continuing, kind + rule.add, usable);
    for (const passed of rule.flags) this.#passedOn.add(passed);
  }

  entriesOf(word: string): readonly DictionaryEntry[] {
    return this.#entries.get(word) ?? [];
  }

  /**
   * All words one entry stands for: the word itself, up to two suffixes, and prefixes where they may be combined.
   * Compound words are not included; there is no end to them.
   */
  *forms({ word, flags }: DictionaryEntry): Generator<string> {
    if (!this.#isUnfinished(flags)) yield word;
    const suffixed: { form: string; rule: UsableRule; flags: readonly string[] }[] = [];
    for (const rule of this.#rules(flags, 'SFX')) {
      const form = this.#apply(word, rule);
      if (form === null) continue;
      suffixed.push({ form, rule, flags: rule.flags });
      if (!this.#isUnfinished(rule.flags)) yield form;
      for (const second of this.#rules(rule.flags, 'SFX')) {
        const longer = this.#apply(form, second);
        if (longer === null) continue;
        suffixed.push({ form: longer, rule: { ...second, cross: rule.cross && second.cross }, flags: [...rule.flags, ...second.flags] });
        if (!this.#isUnfinished(second.flags)) yield longer;
      }
    }

    for (const prefix of this.#rules(flags, 'PFX')) {
      const form = this.#apply(word, prefix);
      if (form !== null && !this.#isUnfinished(prefix.flags)) yield form;
      if (form !== null) {
        for (const suffix of this.#rules(prefix.flags, 'SFX')) {
          const longer = this.#apply(form, suffix);
          if (longer !== null && !this.#isUnfinished(suffix.flags)) yield longer;
        }
      }
      if (!prefix.cross) continue;
      for (const { form: start, rule } of suffixed) {
        const both = rule.cross && this.#isPair(prefix, rule) ? this.#apply(start, prefix) : null;
        if (both !== null) yield both;
      }
    }
    // A suffix may bring its own prefixes.
    for (const { form: start, flags: further } of suffixed) {
      for (const prefix of this.#rules(further, 'PFX')) {
        const both = this.#apply(start, prefix);
        if (both !== null) yield both;
      }
    }
  }

  hasForms(entry: DictionaryEntry): boolean {
    for (const form of this.forms(entry)) if (form !== entry.word) return true;
    return false;
  }

  /** An entry of another word that makes this one with affix rules. In rare cases one that Hunspell would not accept. */
  originOf(word: string): DictionaryEntry | undefined {
    const suffixed = (form: string, prefix?: UsableRule): DictionaryEntry | undefined => {
      const wanted = prefix ? [prefix.flag] : [];
      for (const [base, outer] of this.#undo(form, 'SFX')) {
        const entry = this.#entryWith(base, [...wanted, outer.flag], word) ?? this.#entryWith(base, [outer.flag], word, prefix && outer.flags.includes(prefix.flag));
        if (entry) return entry;
        if (!this.#passedOn.has(outer.flag)) continue;
        for (const [stem, inner] of this.#undo(base, 'SFX', true)) {
          if (!inner.flags.includes(outer.flag)) continue;
          const found = this.#entryWith(stem, [...wanted, inner.flag], word);
          if (found) return found;
        }
      }
      return undefined;
    };
    const found = suffixed(word);
    if (found) return found;
    for (const [base, prefix] of this.#undo(word, 'PFX')) {
      const entry = this.#entryWith(base, [prefix.flag], word) ?? suffixed(base, prefix);
      if (entry) return entry;
    }
    return undefined;
  }

  #entryWith(word: string, flags: readonly string[], except: string, isPossible: boolean | undefined = true): DictionaryEntry | undefined {
    if (!isPossible || word === except) return undefined;
    return this.entriesOf(word).find((entry) => flags.every((flag) => entry.flags.includes(flag)));
  }

  /** What `form` was before each of the rules that could have made it. */
  *#undo(form: string, kind: 'PFX' | 'SFX', onlyWithFlags = false): Generator<[base: string, rule: UsableRule]> {
    const rules = onlyWithFlags ? this.#continuing : this.#byEnding;
    for (let length = 0; length <= form.length; length++) {
      const [add, rest] = kind === 'SFX'
        ? [form.slice(form.length - length), form.slice(0, form.length - length)]
        : [form.slice(0, length), form.slice(length)];
      for (const rule of rules.get(kind + add) ?? []) {
        const base = kind === 'SFX' ? rest + rule.strip : rule.strip + rest;
        if (rule.fits.test(base)) yield [base, rule];
      }
    }
  }

  #rules(flags: readonly string[], kind: 'PFX' | 'SFX'): UsableRule[] {
    return flags.flatMap((flag) => this.#byFlag.get(flag)?.filter((rule) => rule.kind === kind) ?? []);
  }

  #isUnfinished(flags: readonly string[]): boolean {
    return (
      (this.#needsAffix !== undefined && flags.includes(this.#needsAffix)) ||
      (this.#circumfix !== undefined && flags.includes(this.#circumfix))
    );
  }

  /** Both or neither may be marked as halves of a circumfix, as in ge-…-t. */
  #isPair(prefix: UsableRule, suffix: UsableRule): boolean {
    if (this.#circumfix === undefined) return true;
    return prefix.flags.includes(this.#circumfix) === suffix.flags.includes(this.#circumfix);
  }

  #apply(word: string, { kind, strip, add, fits }: UsableRule): string | null {
    if (word.length < strip.length + (this.#fullStrip ? 0 : 1) || !fits.test(word)) return null;
    if (kind === 'SFX') return word.endsWith(strip) ? word.slice(0, word.length - strip.length) + add : null;
    return word.startsWith(strip) ? add + word.slice(strip.length) : null;
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
