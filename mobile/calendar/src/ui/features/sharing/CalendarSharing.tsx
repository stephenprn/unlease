/**
 * One's calendar shared with people of the server (`calendar/services/sharedCalendars`), both sides,
 * as the web's `CalendarSharing`:
 *
 * - « Partager mon agenda » (`SharingSection`, the sheet of one of the person's own settings in
 *   Réglages): the people it is shared with, each with how much they see and where their invitation
 *   stands, a way to stop, « Inviter à nouveau » after a no, and the others to invite. Every change is
 *   a record written here, sent when the server is reached.
 * - The invitations waiting for an answer (`Invitations`, over « Autres agendas »; said once on a
 *   slip when one arrives, `@app/hooks/useInvitationNotice`): who offers what, « Accepter » or « Refuser ».
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@unlease/core/i18n';
import type { Person } from '@unlease/core/sync/accounts';
import { SHARE_DETAILS, type CalendarFeed, type CalendarShare, type ShareDetail } from '@unlease/calendar/models/events';
import { invitations, invitationWords, liveShares, peopleToInvite, personOfCalendar, SHARE_DETAIL_HELP, SHARE_DETAIL_NAMES, shareLine } from '@unlease/calendar/services/sharedCalendars';
import { acceptCalendar, declineCalendar, inviteToCalendar, setShareDetail, stopSharingCalendar } from '@app/store/actions';
import { useLibraryStore } from '@app/store/libraryStore';
import { fetchDirectory } from '@shared/app/accounts';
import { selectAccount, selectSignedServer, useSettingsStore } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';

import { AppText, Button, EmptyLine, ListRow, PersonTile, Segmented } from '@shared/ui/components';
import { GroupHead } from '@shared/ui/features/settings/GroupHead';
import { Section } from '@shared/ui/features/settings/Section';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

const failureOf = (failure: unknown): string => (failure instanceof Error ? failure.message : t('Server unreachable'));

/** A person the calendar is shared with: who, where it stands, how much they see, a way to stop. */
function ShareRow({ share, known }: { share: CalendarShare; known: Person | undefined }) {
  // As the server names them now; as they were named when invited once their account is gone.
  const person: Person = known ?? { id: share.personId, name: share.personName, color: share.personColor };
  const declined = share.state === 'declined';
  return (
    <View style={styles.share}>
      <View style={styles.shareHead}>
        <PersonTile person={person} size={36} />
        <View style={styles.grow}>
          <AppText variant="body" numberOfLines={1}>
            {person.name}
          </AppText>
          <AppText variant="meta">{shareLine(share)}</AppText>
        </View>
        <Button
          kind="text"
          small
          label={declined ? t('Remove') : t('Stop sharing')}
          onPress={() => showSnack(declined ? t('Invitation removed') : t('No longer shared with {name}', { name: person.name }), { label: t('Undo'), run: stopSharingCalendar(share) }, { tone: 'success' })}
        />
      </View>
      {/* What they see, on the names' column under the name; after a no, the way to ask again. */}
      <View style={styles.shareChoice}>
        {declined ? (
          known ? (
            <View style={styles.start}>
              <Button kind="tonal" small label={t('Invite again')} onPress={() => inviteToCalendar(known, share.detail)} />
            </View>
          ) : null
        ) : (
          <Segmented label={t('What {name} sees', { name: person.name })} value={share.detail} onChange={(detail: ShareDetail) => setShareDetail(share, detail)} options={SHARE_DETAILS.map(detail => ({ value: detail, label: SHARE_DETAIL_NAMES[detail] }))} />
        )}
      </View>
    </View>
  );
}

/** « Partager mon agenda »: the screen's sheet (its « i » is `CALENDAR_SHARING_INFO`). */
export function SharingSection() {
  const theme = useTheme();
  const server = useSettingsStore(selectSignedServer);
  const me = useSettingsStore(selectAccount);
  const shares = useLibraryStore(s => s.shares);
  const live = useMemo(() => liveShares(Object.values(shares)), [shares]);
  const [people, setPeople] = useState<readonly Person[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const signedIn = Boolean(server && me && !me.serverKey);

  useEffect(() => {
    if (!server || !signedIn) return;
    let alive = true;
    fetchDirectory(server).then(
      list => {
        if (!alive) return;
        setPeople(list);
        setFailed(null);
      },
      failure => alive && setFailed(failureOf(failure)),
    );
    return () => {
      alive = false;
    };
  }, [server, signedIn]);

  if (!signedIn) {
    return (
      <View style={styles.block}>
        <AppText variant="body">{t('Sign in with your account to share your calendar: the people of the server then find it in their own Agenda.')}</AppText>
      </View>
    );
  }
  const rest = peopleToInvite(people ?? [], live, me?.id ?? null);
  const alone = people !== null && people.filter(person => person.id !== me?.id).length === 0;
  return (
    <View>
      {live.length > 0 ? (
        <>
          <View style={styles.firstHead}>
            <AppText variant="section" color={theme.color.inkMuted} accessibilityRole="header">
              {t('Shared with')}
            </AppText>
          </View>
          {live.map(share => (
            <ShareRow key={share.id} share={share} known={people?.find(person => person.id === share.personId)} />
          ))}
          {/* What the two choices mean, once, at the group's foot. */}
          <AppText variant="meta" style={styles.help}>
            {SHARE_DETAIL_NAMES.details}: {SHARE_DETAIL_HELP.details} {SHARE_DETAIL_NAMES.busy}: {SHARE_DETAIL_HELP.busy}
          </AppText>
        </>
      ) : null}
      {people === null ? (
        <ListRow icon={failed ? 'cloudOff' : 'people'} title={failed ?? t('Reading who is here…')} />
      ) : alone ? (
        <EmptyLine glyph="people" text={t('You are alone on this server: an admin adds people in the Administration.')} style={styles.block} />
      ) : rest.length > 0 ? (
        <>
          {live.length > 0 ? (
            <GroupHead title={t('Invite someone else')} />
          ) : (
            <View style={styles.firstHead}>
              <AppText variant="section" color={theme.color.inkMuted} accessibilityRole="header">
                {t('Invite someone')}
              </AppText>
            </View>
          )}
          {rest.map(person => (
            <ListRow
              key={person.id}
              leading={<PersonTile person={person} size={36} />}
              title={person.name}
              trailing={
                <Button
                  kind="tonal"
                  small
                  icon="plus"
                  label={t('Invite')}
                  onPress={() => {
                    inviteToCalendar(person, 'details');
                    showSnack(t('{name} is invited: your calendar shows in their Agenda once they accept.', { name: person.name }), undefined, { tone: 'success' });
                  }}
                />
              }
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

function InvitationRow({ feed }: { feed: CalendarFeed }) {
  const person = personOfCalendar(feed);
  return (
    <View style={styles.share}>
      <View style={styles.shareHead}>
        {person ? <PersonTile person={person} size={36} /> : null}
        <View style={styles.grow}>
          <AppText variant="body">{invitationWords(feed)}</AppText>
          <AppText variant="meta">{t('It shows among your other calendars, and you can take it off whenever you want.')}</AppText>
        </View>
      </View>
      <View style={styles.answers}>
        <Button kind="text" small label={t('Decline')} 
          // A no is final for this invitation (its owner can invite again): no way back offered.
          onPress={() => {
            declineCalendar(feed);
            showSnack(t('Invitation declined'));
          }}
        />
        <Button
          kind="tonal"
          small
          icon="check"
          label={t('Accept')}
          onPress={() => {
            acceptCalendar(feed);
            showSnack(t('Accepted: the events of {name} arrive in a moment.', { name: feed.name }), undefined, { tone: 'success' });
          }}
        />
      </View>
    </View>
  );
}

/** The invitations waiting for an answer, on a sheet of their own; nothing when there is none. */
export function Invitations() {
  const feeds = useLibraryStore(s => s.feeds);
  const waiting = useMemo(() => invitations(Object.values(feeds)), [feeds]);
  if (waiting.length === 0) return null;
  return (
    <Section title={t('Invitations')}>
      {waiting.map(feed => (
        <InvitationRow key={feed.id} feed={feed} />
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  // On the panel's column (16 in), as a section's fields.
  block: { paddingHorizontal: 16, paddingVertical: 12 },
  // A group's name at the panel's top: `GroupHead`'s, without the hairline that parts it from what is above.
  firstHead: { paddingTop: 12, paddingBottom: 4, paddingHorizontal: 16 },
  share: { paddingVertical: 6, gap: 8 },
  // A list row's columns: the face's slot from 8 in, the words 12 after it.
  shareHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 8, paddingRight: 4 },
  // Their choice on the names' column, under the name (the tile's slot is 58 wide).
  shareChoice: { paddingLeft: 8 + 58 + 12, paddingRight: 16 },
  start: { flexDirection: 'row' },
  // « Refuser » then « Accepter », at the row's end.
  answers: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingRight: 12 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  help: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
});
