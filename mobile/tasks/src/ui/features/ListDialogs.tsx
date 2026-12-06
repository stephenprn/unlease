/** A list named (« Nouvelle liste », « Renommer la liste »): one field in a dialog. */
import React, { useEffect, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { TASK_LIMITS } from '@unlease/tasks/models/task';
import { Dialog, TextField } from '@shared/ui/components';

export function ListNameDialog({ visible, title, initial = '', confirmLabel, onConfirm, onCancel }: { visible: boolean; title: string; initial?: string; confirmLabel: string; onConfirm: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  useEffect(() => {
    if (visible) setName(initial);
  }, [visible, initial]);
  return (
    <Dialog visible={visible} title={title} confirmLabel={confirmLabel} onCancel={onCancel} onConfirm={() => (name.trim() ? onConfirm(name.trim()) : onCancel())}>
      <TextField label={t('Name')} value={name} onChangeText={setName} maxLength={TASK_LIMITS.list} autoFocus returnKeyType="done" onSubmitEditing={() => name.trim() && onConfirm(name.trim())} />
    </Dialog>
  );
}
