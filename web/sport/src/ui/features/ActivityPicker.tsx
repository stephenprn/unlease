/**
 * « Autre activité »: what else one does than the weight room (a run, a swim, a class), each a tile
 * with its cut-out on its stone, pressed whole to start it at once.
 */
import { t } from '@unlease/core/i18n';
import { ACTIVITIES, WEIGHTS } from '@unlease/sport/data/catalogue';

import { DialogFrame } from '@shared/ui/components/Dialog';
import { EmblemStone } from '@shared/ui/components/Emblem';
import { Layer } from '@shared/ui/components/Layer';
import styles from '../sport.module.css';

export function ActivityPicker({ open, onClose, onPick }: { readonly open: boolean; readonly onClose: () => void; readonly onPick: (activity: string) => void }) {
  return (
    <Layer open={open} onDismiss={onClose} kind="center" label={t('Another activity')}>
      <DialogFrame title={t('Another activity')} onClose={onClose} kind="list" className={styles.activityDialog}>
        <ul className={styles.activityGrid}>
          {ACTIVITIES.filter(activity => activity.id !== WEIGHTS).map(activity => (
            <li key={activity.id}>
              <button type="button" className={styles.activityTile} onClick={() => onPick(activity.id)}>
                <EmblemStone id={activity.id} emblem={activity.art} color={activity.color} size={30} width={56} height={56} />
                <span className="t-body">{t(activity.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogFrame>
    </Layer>
  );
}
