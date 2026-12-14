/**
 * « Quitter ? »: asked when this person puts away (the bin, a deletion) what someone else shares with
 * them. Nothing was written: the note, list, event or page is its owner's, and leaving only takes
 * it off this person's apps (`leaveShare`), never out of anyone else's.
 */
import { t } from '@unlease/core/i18n';

import { leaveShare } from '../../../app/sharing';
import { askLeave, showError, showSnack, useUiStore } from '../../../app/store/ui';
import { Confirm } from '../../components/Dialog';

export function LeaveDialog() {
  const shares = useUiStore(s => s.leaveAsk);
  const owners = [...new Set((shares ?? []).map(share => share.owner.name))].join(', ');
  return (
    <Confirm
      open={shares !== null}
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
          failure => showError(failure instanceof Error ? failure.message : t('Server unreachable')),
        );
      }}
    />
  );
}
