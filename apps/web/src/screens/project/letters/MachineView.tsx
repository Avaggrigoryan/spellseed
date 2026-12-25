import { lettersOf, scriptOf, type LanguageSettings } from '@spellseed/core';
import { t, tx } from '../../../i18n/index.ts';
import { UserText } from '../../../ui/index.ts';
import type { LetterFacts } from '../../../worker/letters.ts';
import { scriptName, visible } from './names.ts';

/** A word letter by letter, with the alphabet each letter comes from under it. */
export function Cells({ word, main, language }: { word: string; main: string | undefined; language: LanguageSettings }) {
  return (
    <ol class="cells" dir={language.direction}>
      {lettersOf(word).map((letter, index) => {
        const script = scriptOf(letter);
        const isOther = script !== 'Zyyy' && script !== main;
        return (
          <li key={index} class="cell" data-other={isOther || undefined}>
            <UserText language={language}>{visible(letter)}</UserText>
            <span class="cell-script">{script === 'Zyyy' ? '' : scriptName(script)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Words typed with letters of two alphabets look right to people and are something else to a computer. */
export function MixedWords({ facts, language }: { facts: LetterFacts; language: LanguageSettings }) {
  const { mixed, mainScript } = facts;
  if (mixed.examples.length === 0) return null;
  return (
    <section class="stack" aria-labelledby="mixed">
      <h2 id="mixed" class="letters-heading">
        {t('letters.mixedTitle')}
      </h2>
      <p class="reading">{t('letters.mixedBody', { count: mixed.words })}</p>
      <ul class="stack mixed-words">
        {mixed.examples.map(({ typed, read }) => (
          <li key={typed} class="stack">
            <Cells word={typed} main={mainScript} language={language} />
            <p>{tx('letters.mixedRead', { word: <UserText language={language}>{read}</UserText> })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
