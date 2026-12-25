/**
 * Shared types. Every package builds against this file, so treat it as a contract:
 * add to it freely, but do not rename or repurpose what is here.
 *
 * All strings that hold words are NFC and already cleaned (see normalize.ts).
 */

/** How words are written in this language. */
export interface LanguageSettings {
  /** BCP 47 tag, for example "lad", "sme" or "az-Arab". */
  tag: string;
  /** The language's own name for itself. */
  name: string;
  englishName?: string;
  direction: 'ltr' | 'rtl';
  /** Characters besides letters and marks that may stand INSIDE a word, for example "'-". */
  wordChars: string;
  /** Subset of wordChars that may also stand at the START or END of a word. */
  edgeChars: string;
  /** Marks that may appear in running text but are not part of spelling, for example Armenian "՛՜՞" or Arabic vowel signs. */
  ignoreChars: string;
  /** All apostrophe look-alikes inside words become this one. null leaves them alone. */
  apostrophe: string | null;
  /** "turkic" pairs i/İ and ı/I. "none" is for scripts without capitals. */
  casing: 'default' | 'turkic' | 'none';
  /** Accept "foo-bar" when "foo" and "bar" are both known (Hunspell's default behaviour). */
  splitAtHyphen: boolean;
  /** Characters somebody confirmed although they are rare or from another script, so that nobody is asked again. */
  knownLetters?: string[];
}

export interface CleanSettings {
  /** Count a line that is repeated many times only once. */
  dedupeLines: boolean;
  /** Inside a word that mixes scripts, swap look-alike letters to the word's main script. */
  fixMixedScripts: boolean;
  /** Extra replacements the user approved, applied in order to the text before splitting into words. */
  replacements: { from: string; to: string }[];
  /** Indexes "sourceId:lineNumber" the user excluded (foreign passages and the like). */
  excludedLines: string[];
}

export interface ReviewSettings {
  /** Accept common, unsuspicious words without asking. Always visible and adjustable. */
  autoAccept: boolean;
  autoMinCount: number;
  autoMaxSuspicion: number;
  /** Put words nobody has looked at into the dictionary too. Off by default. */
  includeOpen: boolean;
}

export interface Source {
  id: string;
  title: string;
  author?: string;
  licence?: string;
  /** Free text: who gave permission, or community rules about this material. */
  permission?: string;
  /** Missing when a project is shared without its texts. */
  text?: string;
  /** When false the text is never written into a saved or exported project. */
  shareText: boolean;
  /** SHA-256 of the UTF-8 text, hex. */
  sha256: string;
  words: number;
}

export type Verdict = 'yes' | 'no' | 'later';

export interface Decision {
  word: string;
  verdict: Verdict;
  /** Accept the word but never offer it as a suggestion. */
  noSuggest?: true;
  /** For verdict "no": the right spelling. Becomes a suggestion rule. */
  fix?: string;
  /** Off unless the user turns names on. */
  by?: string;
  /** YYYY-MM-DD. */
  at?: string;
  note?: string;
}

/** Take `strip` off that end of the base word, then put `add` on. Both empty means "leave this end alone". */
export interface EdgeEdit {
  strip: string;
  add: string;
}

/** One way to turn a base word into another form. */
export interface FormOp {
  pre: EdgeEdit;
  suf: EdgeEdit;
  label?: string;
}

export interface PatternMember {
  word: string;
  verdict: 'yes' | 'no';
  /** Indexes into Pattern.ops whose result is wrong for this word. */
  except: number[];
  /** "bulk" when accepted together with others rather than looked at one by one. */
  via?: 'bulk';
}

/** What the program learned from the forms of one example word. */
export interface Pattern {
  id: string;
  name: string;
  example: { base: string; forms: string[] };
  ops: FormOp[];
  members: PatternMember[];
  enabled: boolean;
}

export interface ProjectInfo {
  title: string;
  description: string;
  authors: string[];
  /** SPDX identifier, or free text. Applies to the dictionary, not to the texts. */
  licence: string;
  homepage?: string;
  /** Version of the dictionary, "1.0.0". */
  version: string;
  /** The permanent id of the Firefox add-on, when its publisher chose one. Updates find the add-on by it. */
  addonId?: string;
}

/** One of the two answers that two copies of a project gave to the same question. */
export interface DifferenceSide<T> {
  /** Name of the file it was merged from; missing for the project it was merged into. */
  from?: string;
  /** Missing when that copy had no value for a setting. */
  answer?: T;
}

/** What a pattern does for one word, as somebody answered it. `forms` are the accepted ones, spelled out. */
export interface MemberAnswer {
  verdict: 'yes' | 'no';
  forms: string[];
}

/**
 * A question on which two merged copies disagreed. It stays with the project so that it can be settled days later,
 * and afterwards so that merging the same copy once more does not ask it again.
 */
export type Difference = { settled?: true } & (
  | { kind: 'word'; word: string; sides: [DifferenceSide<Decision>, DifferenceSide<Decision>] }
  | { kind: 'member'; pattern: string; word: string; sides: [DifferenceSide<MemberAnswer>, DifferenceSide<MemberAnswer>] }
  /** `path` as in "info.title" or "patterns/plural.name". */
  | { kind: 'setting'; path: string; sides: [DifferenceSide<unknown>, DifferenceSide<unknown>] }
  /** Two texts had the same id. The project has both. */
  | { kind: 'source'; id: string; renamed: string }
);

export interface Project {
  format: 'spellseed-project';
  version: '1.0';
  language: LanguageSettings;
  info: ProjectInfo;
  clean: CleanSettings;
  review: ReviewSettings;
  sources: Source[];
  /** Keyed by Decision.word. */
  decisions: Map<string, Decision>;
  patterns: Pattern[];
  /** Word counts carried along when the texts themselves are not. */
  sharedCounts?: Map<string, number>;
  /** What merged copies disagreed about, settled or not. */
  differences?: Difference[];
  /** Whatever else a newer program keeps in differences.json. */
  differencesMore?: Record<string, unknown>;
  report?: ReportCard;
}

/* ---------- what the text contains ---------- */

export interface Sample {
  source: number;
  /** Offsets into LexiconSource.text (the cleaned text). */
  start: number;
  end: number;
}

export interface WordEntry {
  id: number;
  /** The spelling that would go into the dictionary (see "Casing" in docs/ARCHITECTURE.md). */
  word: string;
  /** Lower-cased key; unique in the lexicon. */
  key: string;
  count: number;
  lower: number;
  title: number;
  upper: number;
  mixed: number;
  /** Title-case occurrences that were not at the start of a sentence. */
  titleMid: number;
  /** True when the word was only seen where a capital says nothing, so lower case is a guess. */
  caseGuess: boolean;
  /** Indexes into Lexicon.sources. */
  sources: number[];
  /** Up to 3. */
  samples: Sample[];
}

export interface LexiconSource {
  id: string;
  title: string;
  /** Cleaned text; offsets in Sample point into it. "" when not available. */
  text: string;
  tokens: number;
}

/** A run of neighbouring words from one source, the unit that is held out when measuring. */
export interface Block {
  source: number;
  /** Half-open range into Lexicon.tokens. */
  start: number;
  end: number;
}

export interface Lexicon {
  entries: WordEntry[];
  byKey: Map<string, number>;
  /** The running text as entry ids, in order. Empty when only shared counts are known. */
  tokens: Uint32Array;
  blocks: Block[];
  sources: LexiconSource[];
  totalTokens: number;
}

export interface CharacterInfo {
  char: string;
  count: number;
  script: string;
  /** Number of distinct words that contain it. */
  words: number;
  examples: string[];
  issue?: 'rare' | 'other-script' | 'look-alike' | 'apostrophe-variant' | 'digit' | 'symbol';
  /** For look-alikes and apostrophes: what it was probably meant to be. */
  meant?: string;
}

export interface SourceNote {
  kind: 'repeated-lines' | 'foreign' | 'unlike-others' | 'mixed-apostrophes' | 'mixed-scripts' | 'mostly-symbols' | 'short';
  source: string;
  /** "sourceId:lineNumber" keys, ready for CleanSettings.excludedLines. */
  lines: string[];
  examples: string[];
  /** For "foreign": the language it looks like, as a BCP 47 tag. */
  looksLike?: string;
  count: number;
}

/* ---------- review ---------- */

export type SuspicionReason =
  | { kind: 'near-common'; word: string; count: number }
  | { kind: 'odd-letters'; letters: string }
  | { kind: 'mixed-script' }
  | { kind: 'repeated-letter'; letters: string }
  | { kind: 'seen-once' }
  | { kind: 'one-source' }
  | { kind: 'maybe-name' }
  | { kind: 'looks-foreign'; tag: string };

export interface Suspicion {
  /** 0 = nothing odd, 1 = almost certainly a mistake. */
  score: number;
  reasons: SuspicionReason[];
}

/** "auto" = accepted by the frequency rule, "open" = nobody has decided. */
export type WordState = Verdict | 'auto' | 'open';

export interface PatternCandidate {
  word: string;
  /** Forms of this word that really occur in the text. */
  seen: string[];
  /** One result per op, null when the op cannot apply to this word or somebody refused what it makes. */
  forms: (string | null)[];
  score: number;
}

export interface EndingSuggestion {
  op: FormOp;
  /** Number of words seen both with and without it. */
  pairs: number;
  examples: { base: string; form: string }[];
  /** Pairs that look accidental, shown so the user can judge. */
  doubtful: { base: string; form: string }[];
  score: number;
}

/* ---------- the finished dictionary ---------- */

export interface DictionaryStats {
  /** Lines in the .dic file. */
  entries: number;
  /** Distinct words the dictionary accepts, not counting capitalised variants. */
  accepts: number;
  patterns: number;
}

export interface CompiledDictionary {
  aff: string;
  dic: string;
  stats: DictionaryStats;
  warnings: string[];
}

export type Grade = 'not-enough-text' | 'draft' | 'usable' | 'strong';

/** Defined exactly in spec/report-card.md. Shares are 0..1. */
export interface ReportCard {
  format: 'spellseed-report';
  version: '1.0';
  language: string;
  grade: Grade;
  /** Words of running text the measurement is based on. */
  textWords: number;
  distinctWords: number;
  /** How text was held out: whole sources, or passages within sources. */
  heldOut: 'sources' | 'passages';
  folds: number;
  /** Share of unseen running words the dictionary knows; low and high are the worst and best fold. */
  running: { value: number; low: number; high: number };
  distinct: { value: number; low: number; high: number };
  /** Correct words that would be underlined on a page of 250 words. */
  falseAlarmsPerPage: number;
  /** Share of made-up one-letter mistakes that get caught. */
  typosCaught: number;
  /** Recognition for growing amounts of text. */
  curve: { words: number; running: number }[];
  /** Estimate for twice as much text, null when the curve is too short to say. */
  forecastDouble: number | null;
  dictionary: DictionaryStats;
}
