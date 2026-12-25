import { FIXES, type FixCode } from '@spellseed/core';
import { useRef } from 'preact/hooks';
import { formatNumber, locale, t, tx, type Key } from '../../i18n/index.ts';
import { useLive } from '../../state/index.ts';
import { announce, Button, Icon, Notice, UserText } from '../../ui/index.ts';
import type { DictionaryFacts, IssueGroup, LintCode } from '../../worker/dictionary.ts';
import { scriptName } from '../new/languages.ts';
import { Encoding } from './Encoding.tsx';
import { about, askAbout, changes, nameEncoding, problemText, putRight, takeBackFix, type Opened } from './state.ts';

const SEVERITIES = ['error', 'warning', 'note'] as const;

/** So many words Hunspell is asked about, unless the dictionary is small. */
const TRIED = 2000;

const wording = (code: LintCode) => code.replaceAll('-', '_') as 'not_nfc';
const whatIs = (code: LintCode, count: number) => t(`repair.what_${wording(code)}` as Key, { count });

/** What is wrong with the dictionary, what it causes, and what can be done about it. */
export function Issues({ dictionary, facts: { entries, open, done, language, readings } }: { dictionary: Opened; facts: DictionaryFacts }) {
  const title = useRef<HTMLHeadingElement>(null);
  // The answers of Hunspell only change with the repairs, not with single words.
  const effect = useLive(
    () => {
      const { encoding, fixes } = changes.value;
      return { dictionary: dictionary.files.id, about: [encoding, ...fixes].join(' ') };
    },
    () => askAbout('repairEffect', { ...about()!, changes: { ...changes.peek(), add: [], remove: [] } }),
  );
  const safe = open.filter(({ fixable }) => fixable > 0).length;

  /** The button that was pressed is about to go away, so the keyboard needs another place. */
  const fix = (codes: readonly FixCode[]) => {
    putRight(codes);
    title.current!.focus();
    announce(t('repair.doneTitle'));
  };

  const recognise = (encoding: string) => {
    nameEncoding(encoding);
    title.current!.focus();
    announce(t('repair.doneTitle'));
  };

  const { value: result } = effect.value;
  const usual = Math.min(TRIED, entries);
  return (
    <section class="repair-part">
      <h2 ref={title} tabIndex={-1}>
        {t('repair.issuesTitle')}
      </h2>
      {effect.error.value ? (
        <Notice kind="problem" title={t('repair.checkFailed')}>
          <p>{problemText(effect.error.value)}</p>
        </Notice>
      ) : (
        usual > 0 && (
          <p class="repair-effect turns" aria-live="polite">
            {result && result.tried > 0 && (
              <span>
                {t('repair.effect', { count: result.tried })}{' '}
                {result.before === result.after
                  ? t('repair.effectOne', { count: result.after })
                  : <mark>{t('repair.effectBoth', { count: result.after, before: formatNumber(result.before) })}</mark>}
              </span>
            )}
            {/* Keeps the room for the longest that can be said. The answer can take seconds, and the first button is below it. */}
            <span data-hidden>
              {t('repair.effect', { count: usual })} {t('repair.effectBoth', { count: usual, before: formatNumber(usual) })}
            </span>
          </p>
        )
      )}
      {open.length === 0 && <p class="reading">{t(done.length > 0 ? 'repair.soundNow' : 'repair.sound')}</p>}
      {safe > 0 && (
        <div class="stack repair-all">
          {/* All that there are: one mistake can hide another. */}
          <div>
            <Button kind="primary" onClick={() => fix(FIXES)}>
              {t('repair.fixAll', { count: safe })}
            </Button>
          </div>
          <p class="reading soft">{t('repair.safe')}</p>
        </div>
      )}
      {SEVERITIES.map((severity) => {
        const groups = open.filter((group) => group.severity === severity);
        return (
          groups.length > 0 && (
            <div key={severity}>
              <h3 class="repair-severity">{t(`repair.severity_${severity}`)}</h3>
              <ul class="ruled">
                {groups.map((group) => (
                  <li key={group.code} class="repair-issue">
                    {group.code === 'no-encoding' && readings.length > 0 ? (
                      <Encoding readings={readings} language={language} onChoose={recognise} />
                    ) : (
                      <Issue group={group} dictionary={dictionary} language={language} onFix={() => fix([group.code as FixCode])} />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
      {done.length > 0 && (
        <div>
          <h3 class="repair-severity">{t('repair.doneTitle')}</h3>
          <ul class="ruled">
            {done.map(({ code, places }) => (
              <li key={code} class="repair-done">
                <Icon name="check" />
                <span>{whatIs(code, places)}</span>
                <Button kind="quiet" label={t('repair.takeBackLabel', { what: whatIs(code, places) })} onClick={() => takeBackFix(code)}>
                  {t('repair.takeBack')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

interface IssueProps {
  group: IssueGroup;
  dictionary: Opened;
  language: DictionaryFacts['language'];
  onFix: () => void;
}

/** So few places can stand there without being asked for. */
const FEW = 3;

function Issue({ group, dictionary, language, onFix }: IssueProps) {
  const { code, count, fixable } = group;
  const places = group.places.filter(({ line, values }) => line !== null || values.letters !== undefined);
  const list = (
    <ul class="repair-places small">
      {places.map((place, index) => (
        <li key={index}>
          <Place code={code} place={place} dictionary={dictionary} language={language} />
        </li>
      ))}
      {count > group.places.length && <li>{t('repair.placesMore', { count: count - group.places.length })}</li>}
    </ul>
  );
  return (
    <>
      <div class="stack repair-what">
        <h4>{whatIs(code, count)}</h4>
        <p class="reading">{t(`repair.why_${wording(code)}` as Key)}</p>
        {fixable > 0 ? (
          <div>
            <Button onClick={onFix}>{t(`repair.fix_${wording(code)}` as Key, { count: fixable })}</Button>
          </div>
        ) : (
          hasAdvice(code) && <p class="reading">{t(`repair.todo_${wording(code)}` as Key)}</p>
        )}
      </div>
      {places.length > FEW ? (
        <details>
          <summary>{t('repair.places', { count })}</summary>
          {list}
        </details>
      ) : (
        places.length > 0 && list
      )}
    </>
  );
}

/** For the others there is nothing to do, or the program always can. */
const NO_ADVICE = new Set<LintCode>(['unused-rules', 'byte-order-mark', 'missing-word-count', 'wrong-word-count', 'duplicate-entry']);
const hasAdvice = (code: LintCode) => !NO_ADVICE.has(code);

function Place({ code, place: { file, line, values }, dictionary, language }: { code: LintCode; place: IssueGroup['places'][number] } & Pick<IssueProps, 'dictionary' | 'language'>) {
  const path = dictionary.found[file];
  const where = line === null ? null : t('repair.line', { file: path.slice(path.lastIndexOf('/') + 1), line: formatNumber(line) });
  return (
    <>
      {where && <span class="soft repair-line">{where}</span>} <span>{detail(code, values, language)}</span>
    </>
  );
}

const sign = (text: string) => <code translate={false}>{text}</code>;

function detail(code: LintCode, values: IssueGroup['places'][number]['values'], language: DictionaryFacts['language']) {
  const { name = '', declared, found = 0, text = '', flag = '', otherLine = 0, letters, scripts = [] } = values;
  const word = (
    <UserText language={language} size="plain">
      {text}
    </UserText>
  );
  switch (code) {
    case 'wrong-rule-count':
    case 'wrong-table-count':
      return declared === undefined
        ? tx('repair.at_noCount', { name: sign(name), found: formatNumber(found) })
        : tx('repair.at_count', { name: sign(name), declared: formatNumber(declared), found: formatNumber(found) });
    case 'missing-word-count':
      return t('repair.at_noWords', { found: formatNumber(found) });
    case 'wrong-word-count':
      return t('repair.at_words', { declared: formatNumber(declared ?? 0), found: formatNumber(found) });
    case 'interrupted-rules':
      return tx('repair.at_between', { name: sign(name) });
    case 'unused-rules':
      return sign(name);
    case 'undefined-flag':
      return tx('repair.at_flag', { flag: sign(flag), text: word, count: found });
    case 'duplicate-entry':
      return tx('repair.at_other', { text: word, otherLine: formatNumber(otherLine) });
    case 'mixed-scripts':
      return tx('repair.at_scripts', { text: word, scripts: scripts.map((script) => scriptName(script, locale.value)).join(', ') });
    case 'missing-from-try':
      return <UserText language={language}>{[...letters!].join(' ')}</UserText>;
    case 'unreadable-line':
    case 'impossible-rule':
      return sign(text);
    default:
      return text === '' ? null : word;
  }
}
