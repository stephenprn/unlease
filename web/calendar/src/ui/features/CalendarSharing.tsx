/**
 * One's calendar shared with people of the server (`calendar/services/sharedCalendars`), both sides:
 *
 * - « Partager mon agenda » (`SharingSection`, a page of Réglages among the person's own): the people
 *   it is shared with, each with how much they see and where their invitation stands, a way to stop,
 *   and the others to invite. Every change is a record written here, sent when the server is reached.
 * - The invitations waiting for an answer (`Invitations`, over « Autres agendas » and said once on a
 *   slip when one arrives): who offers what, « Accepter » or « Refuser ».
 */
import { useEffect, useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import type { Person } from '@unlease/core/sync/accounts';
import type { CalendarFeed, CalendarShare, ShareDetail } from '@unlease/calendar/models/events';
import { SHARE_DETAILS } from '@unlease/calendar/models/events';
import { invitations, invitationWords, liveShares, peopleToInvite, personOfCalendar, SHARE_DETAIL_HELP, SHARE_DETAIL_NAMES, shareLine } from '@unlease/calendar/services/sharedCalendars';

import { fetchDirectory } from '@shared/app/accounts';
import { selectAccount, selectServer, useSettingsStore } from '@shared/app/store/settings';
import { showSnack, showUndo } from '@shared/app/store/ui';
import { Button } from '@shared/ui/components/Button';
import { EmptyLine } from '@shared/ui/components/EmptyLine';
import { OutlinedBox } from '@shared/ui/components/Outline';
import { PersonTile } from '@shared/ui/components/PersonTile';
import { Segmented } from '@shared/ui/components/Segmented';
import { GroupHead } from '@shared/ui/features/settings/GroupHead';
import settings from '@shared/ui/features/settings/settings.module.css';
import { navigate } from '@shared/ui/router';
import { acceptCalendar, declineCalendar, inviteToCalendar, setShareDetail, stopSharingCalendar } from '../../app/store/actions';
import { useCalendarStore } from '../../app/store/library';
import styles from '../calendar.module.css';
import { paths } from '../routes';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

/** A person the calendar is shared with: who, where it stands, how much they see, a way to stop. */
function ShareRow({ share, known }: { share: CalendarShare; known: Person | undefined }) {
  // As the server names them now; as they were named when invited once their account is gone.
  const person: Person = known ?? { id: share.personId, name: share.personName, color: share.personColor };
  const declined = share.state === 'declined';
  return (
    <li className={styles.shareRow}>
      <PersonTile person={person} size={36} />
      <span className={styles.shareText}>
        <span className="t-body">{person.name}</span>
        <span className="t-meta">{shareLine(share)}</span>
      </span>
      <span className={styles.shareControls}>
        {declined ? (
          known ? (
            <Button kind="tonal" small onClick={() => inviteToCalendar(known, share.detail)}>
              {t('Invite again')}
            </Button>
          ) : null
        ) : (
          <Segmented label={t('What {name} sees', { name: person.name })} value={share.detail} onChange={(detail: ShareDetail) => setShareDetail(share, detail)} options={SHARE_DETAILS.map(detail => ({ value: detail, label: SHARE_DETAIL_NAMES[detail] }))} />
        )}
        <Button kind="text" small onClick={() => showUndo(declined ? t('Invitation removed') : t('No longer shared with {name}', { name: person.name }), stopSharingCalendar(share))}>
          {declined ? t('Remove') : t('Stop sharing')}
        </Button>
      </span>
    </li>
  );
}

/** « Partager mon agenda »: the page's sheet. */
export function SharingSection() {
  const server = useSettingsStore(selectServer);
  const me = useSettingsStore(selectAccount);
  const shares = useCalendarStore(s => s.shares);
  const live = useMemo(() => liveShares(Object.values(shares)), [shares]);
  const [people, setPeople] = useState<readonly Person[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const signedIn = Boolean(server?.token && me && !me.serverKey);

  useEffect(() => {
    if (!server || !signedIn) return;
    let alive = true;
    fetchDirectory(server).then(
      list => alive && setPeople(list),
      failure => alive && setFailed(failureOf(failure)),
    );
    return () => {
      alive = false;
    };
  }, [server, signedIn]);

  if (!signedIn) {
    return (
      <div className={settings.block}>
        <p className="t-body">{t('Sign in with your account to share your calendar: the people of the server then find it in their own Agenda.')}</p>
      </div>
    );
  }
  const rest = peopleToInvite(people ?? [], live, me?.id ?? null);
  const alone = people !== null && people.filter(person => person.id !== me?.id).length === 0;
  return (
    <>
      {live.length > 0 ? (
        <>
          <GroupHead title={t('Shared with')} />
          <ul className={styles.shareRows}>
            {live.map(share => (
              <ShareRow key={share.id} share={share} known={people?.find(person => person.id === share.personId)} />
            ))}
          </ul>
          {/* What each level lets the other person see, the level's name leading its line. */}
          <div className={styles.shareLevels}>
            {SHARE_DETAILS.map(detail => (
              <p key={detail} className="t-meta">
                <span className="t-meta-strong">{SHARE_DETAIL_NAMES[detail]}.</span> {SHARE_DETAIL_HELP[detail]}
              </p>
            ))}
          </div>
        </>
      ) : null}
      {people === null ? (
        <p className={`${settings.help} t-meta`}>{failed ?? t('Reading who is here…')}</p>
      ) : alone ? (
        <EmptyLine text={t('You are alone on this server: an admin adds people in the Administration.')} />
      ) : rest.length > 0 ? (
        <>
          <GroupHead title={live.length > 0 ? t('Invite someone else') : t('Invite someone')} />
          <ul className={styles.shareRows}>
            {rest.map(person => (
              <li key={person.id} className={styles.shareRow}>
                <PersonTile person={person} size={36} />
                <span className={styles.shareText}>
                  <span className="t-body">{person.name}</span>
                </span>
                <Button
                  kind="tonal"
                  small
                  icon="plus"
                  onClick={() => {
                    inviteToCalendar(person, 'details');
                    showSnack(t('{name} is invited: your calendar shows in their Agenda once they accept.', { name: person.name }), undefined, { tone: 'success' });
                  }}
                >
                  {t('Invite')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function InvitationRow({ feed }: { feed: CalendarFeed }) {
  const person = personOfCalendar(feed);
  return (
    <li className={styles.shareRow}>
      {person ? <PersonTile person={person} size={36} /> : null}
      <span className={styles.shareText}>
        <span className="t-body">{invitationWords(feed)}</span>
        <span className="t-meta">{t('It shows among your other calendars, and you can take it off whenever you want.')}</span>
      </span>
      <span className={styles.shareControls}>
        <Button
          kind="text"
          small
          onClick={() => {
            // A no is final for this invitation (its owner can invite again): no way back offered.
            declineCalendar(feed);
            showSnack(t('Invitation declined'));
          }}
        >
          {t('Decline')}
        </Button>
        <Button
          kind="tonal"
          small
          icon="check"
          onClick={() => {
            acceptCalendar(feed);
            showSnack(t('Accepted: the events of {name} arrive in a moment.', { name: feed.name }), undefined, { tone: 'success' });
          }}
        >
          {t('Accept')}
        </Button>
      </span>
    </li>
  );
}

/** The invitations waiting for an answer, on a sheet of their own; nothing when there is none. */
export function Invitations() {
  const feeds = useCalendarStore(s => s.feeds);
  const waiting = useMemo(() => invitations(Object.values(feeds)), [feeds]);
  if (waiting.length === 0) return null;
  return (
    <section aria-label={t('Invitations')}>
      <OutlinedBox kind="panel" lift="card" className={`${styles.panel} paper`}>
        <GroupHead title={t('Invitations')} />
        <ul className={styles.shareRows}>
          {waiting.map(feed => (
            <InvitationRow key={feed.id} feed={feed} />
          ))}
        </ul>
      </OutlinedBox>
    </section>
  );
}

/** The invitations this browser already said on a slip: an invitation is announced once. */
const SAID_KEY = 'unlease.calendar.invitationsSaid';

function said(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(SAID_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Says an invitation that just arrived on a slip, with the way to answer it; once per invitation and browser. */
export function useInvitationNotice(): void {
  const feeds = useCalendarStore(s => s.feeds);
  useEffect(() => {
    const waiting = invitations(Object.values(feeds));
    if (waiting.length === 0) return;
    const known = said();
    const fresh = waiting.filter(feed => !known.has(feed.id));
    if (fresh.length === 0) return;
    try {
      // Only those still waiting are kept: the list never grows past them.
      localStorage.setItem(SAID_KEY, JSON.stringify(waiting.map(feed => feed.id)));
    } catch {
      // Private browsing: said again at the next visit.
    }
    showSnack(invitationWords(fresh[0]!), { label: t('See'), run: () => navigate(paths.feeds) });
  }, [feeds]);
}
