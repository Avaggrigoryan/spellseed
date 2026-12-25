import { t } from '../../../i18n/index.ts';
import { Checkbox } from '../../../ui/index.ts';
import { keysOn, setKeysOn } from './keys.ts';

const KEYS = [
  [['Y'], 'words.keyYes'],
  [['N'], 'words.keyNo'],
  [['L'], 'words.keyLater'],
  [['E'], 'words.keyWrite'],
  [['U'], 'words.keyUndo'],
  [['←', '→'], 'words.keyMove'],
] as const;

/** Which keys answer, and the switch to turn them off. Folded up on a phone, which may have a keyboard after all. */
export function KeyList() {
  return (
    <details class="key-list" open={!matchMedia('(hover: none) and (pointer: coarse)').matches}>
      <summary>{t('words.keys')}</summary>
      {keysOn.value && (
        <ul>
          {KEYS.map(([keys, does]) => (
            <li key={does}>
              {keys.map((key) => (
                <kbd key={key} translate={false}>{key}</kbd>
              ))}{' '}
              {t(does)}
            </li>
          ))}
        </ul>
      )}
      <Checkbox label={t('words.keysOn')} hint={t('words.keysOnHint')} checked={keysOn.value} onChecked={setKeysOn} />
    </details>
  );
}
