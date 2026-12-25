import { ENOUGH_TEXT, packProject, validateProject, type DictionaryStats, type ProjectProblem, type ReportCard } from '@spellseed/core';
import {
  canBeListed, defaultGeckoId, dictionaryName, dictionaryTitle, isGeckoId, languageInLibreOffice, toHtmlChecker, toHunspellZip, toKeymanTsv,
  toOxt, toReportJson, toWordList, toXpi, type HtmlCheckerOptions, type LibreOfficeMenu, type PackageFile, type PackageInput,
} from '@spellseed/exporters';
import type { CallTable } from '../context.ts';

export type PackageKind = 'oxt' | 'xpi' | 'html' | 'zip' | 'words' | 'keyman' | 'report';

const PACKAGES: Record<PackageKind, (input: PackageInput, page: HtmlCheckerOptions) => PackageFile> = {
  oxt: toOxt,
  xpi: (input) => toXpi(input),
  html: toHtmlChecker,
  zip: toHunspellZip,
  words: toWordList,
  keyman: toKeymanTsv,
  report: toReportJson,
};

/** What the screen says about the dictionary as it would be written now. */
export interface HomeFacts {
  stats: DictionaryStats;
  /** Whether somebody can say how good it is: there is enough running text, or a report that came with the project. */
  measurable: boolean;
  /** Plain English, from the dictionary writer: words that cannot go in, and the like. */
  warnings: string[];
  /** What the packages are called while the project has no title of its own. */
  title: string;
  /** What the .aff and .dic files are called. */
  name: string;
  libreOffice: InLibreOffice;
  /** False when there are too many words to write them out one by one. */
  listable: boolean;
  addon: {
    /** The id of the Firefox add-on as long as the project has none of its own. */
    usualId: string;
    /** False when Firefox would refuse the id somebody typed in. */
    isFit: boolean;
  };
}

/** Where LibreOffice shows the language. */
export interface InLibreOffice {
  menu: LibreOfficeMenu;
  name: string;
  /** It has the language without our help. */
  isKnown: boolean;
}

/** What the worker does for the place "Take it home". */
export const homeCalls = {
  homeFacts: ({ project, view }): HomeFacts => {
    const { compiled, lexicon } = view;
    const input = { project, compiled, report: null, date: '' };
    const { menu, menuName, register } = languageInLibreOffice(input);
    const { addonId } = project.info;
    return {
      stats: compiled.stats,
      measurable: project.report ? project.report.grade !== 'not-enough-text' : lexicon.tokens.length >= ENOUGH_TEXT,
      warnings: compiled.warnings,
      title: dictionaryTitle({ ...project, info: { ...project.info, title: '' } }),
      name: dictionaryName(project),
      libreOffice: { menu, name: menuName, isKnown: register === null },
      listable: canBeListed(input),
      addon: { usualId: defaultGeckoId(project), isFit: addonId === undefined || isGeckoId(addonId) },
    };
  },

  /** Reads every text again to see whether it is still the one that was imported, so not something for every keystroke. */
  problems: ({ project }): ProjectProblem[] => validateProject(project),

  /**
   * Writes one package. `date` is today, YYYY-MM-DD, and `page` the texts for the one-page checker. The report comes
   * along, because it may have been made just now.
   */
  makePackage: async (
    { project, view, progress },
    { kind, date, page = {} }: { kind: PackageKind; date: string; page?: HtmlCheckerOptions },
  ): Promise<{ file: PackageFile; report: ReportCard | null }> => {
    const steps = [() => view.lexicon, () => view.compiled, () => view.report];
    for (const [index, step] of steps.entries()) {
      await progress(index, steps.length + 1);
      step();
    }
    await progress(steps.length, steps.length + 1);
    const { compiled, lexicon, report } = view;
    return { file: PACKAGES[kind]({ project, compiled, lexicon, report, date }, page), report };
  },

  /** The project as a file to pass on. Private texts are never in it; with `texts: false` none is. */
  packToShare: ({ project, view }, { texts }: { texts: boolean }) => packProject(project, { texts, lexicon: view.lexicon }),
} satisfies CallTable;
