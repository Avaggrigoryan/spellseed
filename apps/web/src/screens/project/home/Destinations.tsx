import { ENOUGH_TEXT, isDraft, type Project, type ReportCard } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { t, tx } from '../../../i18n/index.ts';
import { store } from '../../../state/index.ts';
import { TextField } from '../../../ui/index.ts';
import type { HomeFacts } from '../../../worker/calls/home.ts';
import { Part } from '../try/Part.tsx';
import { Download, Steps } from './Download.tsx';
import { libreOfficeSteps } from './steps.ts';
import { useTyped } from './use-typed.ts';

const code = (text: ComponentChildren) => <code>{text}</code>;

interface Props {
  project: Project;
  facts: HomeFacts;
  report: ReportCard | null;
}

/** One part for each place where the dictionary can be put to use. */
export function Destinations({ project, facts, report }: Props) {
  return (
    <section class="destinations" aria-labelledby="destinations-title">
      <h2 id="destinations-title">{t('home.whereTitle')}</h2>
      <p class="reading">{t('home.whereAbout')}</p>
      {isDraft(report) && <p class="reading">{t('home.draftFiles')}</p>}
      <div>
        <Part title={<span translate={false}>LibreOffice</span>}>
          <p class="reading">{t('home.oxtAbout')}</p>
          <Download
            kind="oxt"
            label={t('home.oxtDownload')}
            steps={{
              title: t('home.oxtHow'),
              children: (
                <>
                  <Steps steps={libreOfficeSteps(facts.libreOffice)} />
                  <p class="soft small">{t('home.oxtTested')}</p>
                </>
              ),
            }}
          />
        </Part>
        <Part title={t('home.xpiTitle')}>
          <p class="reading">{t('home.xpiAbout')}</p>
          <Download
            kind="xpi"
            label={t('home.xpiDownload')}
            disabled={!facts.addon.isFit}
            steps={{
              title: t('home.xpiHow'),
              children: (
                <>
                  <h4>{t('home.xpiFirefox')}</h4>
                  <Steps
                    steps={[
                      tx('home.xpiSign', {
                        link: (text) => (
                          <a href="https://addons.mozilla.org/developers/" target="_blank" rel="noreferrer">
                            {text}
                          </a>
                        ),
                      }),
                      t('home.xpiOpen'),
                      t('home.xpiChoose'),
                    ]}
                  />
                  <p>{tx('home.xpiTry', { code })}</p>
                  <h4>{t('home.xpiThunderbird')}</h4>
                  <p>{t('home.xpiThunderbirdHow')}</p>
                  <AddonId project={project} facts={facts} />
                </>
              ),
            }}
          />
        </Part>
        <Part title={t('home.htmlTitle')}>
          <p class="reading">{t('home.htmlAbout')}</p>
          <Download
            kind="html"
            label={t('home.htmlDownload')}
            steps={{
              title: t('home.htmlHow'),
              children: (
                <>
                  <Steps steps={[t('home.htmlSend'), t('home.htmlOpen')]} />
                  <p>{t('home.htmlPhone')}</p>
                </>
              ),
            }}
          />
        </Part>
        <Part title={t('home.zipTitle')}>
          <p class="reading">{t('home.zipAbout')}</p>
          <Download
            kind="zip"
            label={t('home.zipDownload')}
            steps={{
              title: t('home.zipHow'),
              children: (
                <ul class="steps-plain">
                  <li>{tx('home.zipMac', { code, name: facts.name })}</li>
                  <li>{tx('home.zipLinux', { code, name: facts.name })}</li>
                  <li>{tx('home.zipCommand', { command: <code>hunspell -d ./{facts.name} text.txt</code> })}</li>
                </ul>
              ),
            }}
          />
        </Part>
        <Part title={t('home.listTitle')}>
          {facts.listable ? (
            <>
              <p class="reading">{t('home.keymanAbout')}</p>
              <Download kind="keyman" label={t('home.keymanDownload')} />
              <p class="reading">{t('home.listAbout')}</p>
              <Download kind="words" label={t('home.listDownload')} />
            </>
          ) : (
            <p class="reading">{t('home.listTooLong', { count: facts.stats.accepts })}</p>
          )}
        </Part>
        {report && (
          <Part title={t('home.reportTitle')}>
            {report.grade === 'not-enough-text' ? (
              <p class="reading">{t('home.reportNone', { count: ENOUGH_TEXT })}</p>
            ) : (
              <>
                <p class="reading">{t('home.reportAbout')}</p>
                <Download kind="report" label={t('home.reportDownload')} />
              </>
            )}
          </Part>
        )}
      </div>
    </section>
  );
}

function AddonId({ project, facts: { addon } }: Pick<Props, 'project' | 'facts'>) {
  const id = useTyped(project.info.addonId ?? '', (value) => {
    const { addonId: _, ...rest } = store.project.value!.info;
    const wanted = value.trim();
    store.edit({ set: { info: wanted ? { ...rest, addonId: wanted } : rest } }, { key: 'home.stepAddonId' });
  });
  return (
    <TextField
      label={t('home.addonId')}
      hint={tx('home.addonIdHint', { id: <code>{addon.usualId}</code> })}
      error={addon.isFit ? undefined : t('home.addonIdUnfit')}
      optional
      {...id}
    />
  );
}
