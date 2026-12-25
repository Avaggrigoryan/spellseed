import type { ProjectProblem } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { href, type Place } from '../../../router.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Part } from '../try/Part.tsx';

/** These stand at the fields, or where the project is shared. */
const SHOWN_ELSEWHERE = new Set<ProjectProblem['code']>(['no-title', 'no-licence', 'bad-version', 'no-permission']);
const SHOWN = 20;

/** Where something can be put right. */
function placeOf(path: string): Extract<Place, 'words' | 'endings' | 'letters' | 'texts'> {
  if (path.startsWith('decisions/')) return 'words';
  if (path.startsWith('patterns/')) return 'endings';
  return path.startsWith('language.') ? 'letters' : 'texts';
}

/** What the program noticed about the project and could not put into the dictionary. Nothing at all in most projects. */
export function Remarks({ warnings }: { warnings: string[] }) {
  const problems = useLive(
    () => store.project.value,
    () => worker.call('problems'),
  );
  const found = (problems.value.value ?? []).filter(({ code }) => !SHOWN_ELSEWHERE.has(code));
  if (found.length + warnings.length === 0) return null;
  const id = store.summary.value!.id;
  return (
    <Part title={t('home.remarksTitle')}>
      <p class="reading">{t('home.remarksAbout')}</p>
      {/* These sentences come from the program itself and are in English. */}
      <ul class="ruled" lang="en" dir="ltr">
        {warnings.map((text) => (
          <li key={text}>{text}</li>
        ))}
        {found.slice(0, SHOWN).map(({ path, code, message }) => (
          <li key={`${path} ${code}`}>
            {message} <a href={href({ name: 'project', id, place: placeOf(path) })}>{t(`shell.place_${placeOf(path)}`)}</a>
          </li>
        ))}
      </ul>
      {found.length > SHOWN && <p>{t('home.remarksMore', { count: found.length - SHOWN })}</p>}
    </Part>
  );
}
