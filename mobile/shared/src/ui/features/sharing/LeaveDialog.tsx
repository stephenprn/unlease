/**
 * « Quitter ? » (the web's `LeaveDialog`): asked when this person puts away (the bin, a deletion)
 * what someone else shares with them. Nothing was written (`writeLocal` asks instead, `onLeaveAsked`):
 * the note, list, event or page is its owner's, and leaving only takes it off this person's apps
 * (`leaveShare`), never out of anyone else's. Mounted once, in the shell, so every app has it.
 */
import React from 'react';

import { t } from '@unlease/core/i18n';
import { leaveShare } from '@shared/app/sharing';
import { askLeave, selectLeaveAsk, showSnack, useUiStore } from '@shared/app/store/uiStore';

import { Dialog } from '../../components';

export function LeaveDialog() {
  const shares = useUiStore(selectLeaveAsk);
  const owners = [...new Set((shares ?? []).map(share => share.owner.name))].join(', ');
  return (
    <Dialog
      visible={shares !== null}
      title={t('Leave what {owner} shares with you?', { owner: owners })}
      message={t('It is not yours to delete. Leaving takes it off your apps and devices; {owner} and the others keep it as it is.', { owner: owners })}
      confirmLabel={t('Leave')}
      danger
      onCancel={() => askLeave(null)}
      onConfirm={() => {
        const leaving = shares ?? [];
        askLeave(null);
        Promise.all(leaving.map(share => leaveShare(share.id))).then(
          () => showSnack(t('You left what {owner} shares', { owner: owners }), undefined, { tone: 'success' }),
          failure => showSnack(failure instanceof Error ? failure.message : t('Server unreachable'), undefined, { tone: 'error' }),
        );
      }}
    />
  );
}
