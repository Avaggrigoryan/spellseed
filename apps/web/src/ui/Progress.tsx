import { useId } from 'preact/hooks';
import { t } from '../i18n/index.ts';
import { Button } from './Button.tsx';
import './progress.css';

interface Props {
  /** What is being done: "Reading 12 files". */
  label: string;
  /** 0 to 1. Leave it out when nobody can say. */
  share?: number | undefined;
  onCancel?: () => void;
}

export function Progress({ label, share, onCancel }: Props) {
  const id = useId();
  const percent = share === undefined ? undefined : Math.floor(Math.min(1, Math.max(0, share)) * 100);
  return (
    <div class="progress">
      <div class="row">
        <span id={id}>{label}</span>
        {onCancel && (
          <Button kind="quiet" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
      <div class="progress-track" role="progressbar" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div class="progress-bar" style={percent === undefined ? undefined : { inlineSize: `${percent}%` }} />
      </div>
    </div>
  );
}
