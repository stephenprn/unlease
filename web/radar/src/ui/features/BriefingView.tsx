/**
 * A briefing as a page reads it: when it was written (and « Nouveau », « Important »), the news in one
 * sentence, its points each followed by the numbers of the sources it rests on, the dates to come with
 * « Ajouter à l'agenda », and the sources in the order the points first cite them: who published
 * each, its title in its own language, its language when it is not the briefing's, its day. Every
 * source opens its page in a new tab, nothing of it fetched by the app.
 */
import { memo, useId } from 'react';

import { t } from '@unlease/core/i18n';
import { formatIsoDay } from '@unlease/core/services/format';
import type { Briefing } from '@unlease/radar/models/briefing';
import { agendaQuery } from '@unlease/radar/services/agenda';
import { briefingWhen, comingDay } from '@unlease/radar/services/days';
import { citedOrder, foreignTag, sourceName } from '@unlease/radar/services/sources';

import { useSettingsStore, selectServerApps } from '@shared/app/store/settings';
import { appHome } from '@shared/app/suitePlaces';
import { Icon } from '@shared/ui/components/Icon';
import { browserPath } from '@shared/ui/router';
import styles from '../radar.module.css';

export interface BriefingViewProps {
  readonly briefing: Briefing;
  readonly subjectTitle: string;
  readonly timeZone: string;
  readonly now: number;
  /** Written since the person last read the subject. */
  readonly fresh: boolean;
  /** The headline as the panel's title (the latest), or as a row's (an earlier one, opened in place). */
  readonly heading: 'h2' | 'h3';
}

/** Whether the server runs Agenda: a date's « Ajouter à l'agenda » opens its form. */
function useAgendaHere(): boolean {
  const apps = useSettingsStore(selectServerApps);
  return apps === null || apps.includes('calendar');
}

function BriefingViewComponent({ briefing, subjectTitle, timeZone, now, fresh, heading }: BriefingViewProps) {
  const order = citedOrder(briefing);
  const number = (at: number): number => order.indexOf(at) + 1;
  const agenda = useAgendaHere();
  const sourcesId = useId();
  const Heading = heading;
  return (
    <article className={styles.briefing} aria-labelledby={`${sourcesId}-title`}>
      <p className={`${styles.briefingWhen} t-meta`}>
        <span>{briefingWhen(briefing.at, now)}</span>
        {briefing.since !== null ? <span>{t('since {when}', { when: briefingWhen(briefing.since, now) })}</span> : null}
        {fresh ? <span className={`${styles.tag} ${styles.tagNew} t-label-small`}>{t('New')}</span> : null}
        {briefing.important ? <span className={`${styles.tag} ${styles.tagImportant} t-label-small`}>{t('Important')}</span> : null}
      </p>
      <Heading id={`${sourcesId}-title`} className={`${styles.headline} ${heading === 'h2' ? 't-title' : 't-body-strong'}`}>
        {briefing.headline}
      </Heading>
      <ul className={styles.points}>
        {briefing.points.map((point, index) => (
          <li key={index} className="t-body">
            {point.text}
            {point.sources.length > 0 ? (
              <span className={styles.cites}>
                {point.sources.map(at => {
                  const source = briefing.sources[at];
                  if (!source) return null;
                  return (
                    <a key={at} className={`${styles.cite} tabular`} href={source.url} target="_blank" rel="noopener noreferrer" aria-label={t('Source {number}: {site}', { number: number(at), site: sourceName(source) })} data-tip={sourceName(source)}>
                      {number(at)}
                    </a>
                  );
                })}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {briefing.dates.length > 0 ? (
        <section className={styles.part} aria-label={t('Dates to come')}>
          <h4 className={`${styles.partTitle} t-section`}>{t('Dates to come')}</h4>
          <ul className={styles.dates}>
            {briefing.dates.map((date, index) => (
              <li key={index} className={styles.date}>
                <Icon name="calendar" size={20} />
                <span className={styles.dateText}>
                  <span className="t-meta-strong">{comingDay(date.day, date.time)}</span>
                  <span className="t-body">{date.title}</span>
                </span>
                {agenda ? (
                  <a className={`${styles.dateAdd} t-label`} href={browserPath(`${appHome('calendar')}/new?${agendaQuery(date, subjectTitle, briefing.sources[order[0] ?? 0] ?? null, timeZone)}`)}>
                    {t('Add to Agenda')}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {briefing.sources.length > 0 ? (
        <section className={styles.part} aria-labelledby={sourcesId}>
          <h4 id={sourcesId} className={`${styles.partTitle} t-section`}>
            {t('Sources')}
          </h4>
          <ol className={styles.sources}>
            {order.map(at => {
              const source = briefing.sources[at]!;
              const foreign = foreignTag(source, briefing);
              return (
                <li key={at}>
                  <a className={styles.source} href={source.url} target="_blank" rel="noopener noreferrer">
                    <span className={`${styles.sourceNumber} tabular`} aria-hidden="true">
                      {number(at)}
                    </span>
                    <span className={styles.sourceText}>
                      <span className={styles.sourceHead}>
                        <span className="t-meta-strong">{sourceName(source)}</span>
                        {foreign ? (
                          <abbr className={`${styles.lang} t-label-small`} title={t('In another language')}>
                            {foreign}
                          </abbr>
                        ) : null}
                        {source.day ? <span className="t-meta">{formatIsoDay(source.day)}</span> : null}
                      </span>
                      <span className={`${styles.sourceTitle} t-meta`} lang={source.lang ?? undefined}>
                        {source.title}
                      </span>
                    </span>
                    <Icon name="external" size={16} className={styles.sourceOut} />
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
    </article>
  );
}

export const BriefingView = memo(BriefingViewComponent);
