/** A new list's name, and a list renamed: a small form over the page. */
import { useState } from 'react';

import { t } from '@unlease/core/i18n';
import { isBlank } from '@unlease/core/services/formChecks';
import { TASK_LIMITS } from '@unlease/tasks/models/task';

import { Button } from '@shared/ui/components/Button';
import { DialogFrame } from '@shared/ui/components/Dialog';
import { FormMessage } from '@shared/ui/components/FormMessage';
import { Layer } from '@shared/ui/components/Layer';
import { TextField } from '@shared/ui/components/TextField';
import { useForm } from '@shared/ui/components/useForm';
import { navigate } from '@shared/ui/router';
import { addList, renameTaskList } from '../../app/store/actions';
import { paths } from '../routes';

function NameDialog({ open, title, initial, action, onSave, onClose }: { open: boolean; title: string; initial: string; action: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  // Opened again, it starts from the name it is given (React's « adjusting state when a prop changes »).
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) setName(initial);
  }
  const form = useForm({ name: isBlank(name) ? t('Give the list a name.') : null });
  return (
    <Layer open={open} onDismiss={onClose} label={title}>
      <DialogFrame
        title={title}
        onClose={onClose}
        onSubmit={form.onSubmit(() => {
          onSave(name);
          onClose();
        })}
        foot={
          <>
            <FormMessage form={form} />
            <Button kind="text" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" icon="check">
              {action}
            </Button>
          </>
        }
      >
        <TextField label={t('Name')} kind="text" field={form.field('name')} value={name} onChange={setName} maxLength={TASK_LIMITS.list} autoFocus enterKeyHint="done" />
      </DialogFrame>
    </Layer>
  );
}

export function NewListDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <NameDialog open={open} title={t('New list')} initial="" action={t('Create')} onSave={name => navigate(paths.list(addList(name)))} onClose={onClose} />;
}

export function RenameListDialog({ open, id, title, onClose }: { open: boolean; id: string; title: string; onClose: () => void }) {
  return <NameDialog open={open} title={t('Rename the list')} initial={title} action={t('Rename')} onSave={name => renameTaskList(id, name)} onClose={onClose} />;
}
