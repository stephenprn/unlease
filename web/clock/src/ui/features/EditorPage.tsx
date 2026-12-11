/**
 * A form as a whole page on a phone-sized window, as Clock for Android opens an alarm's or a timer's
 * (Material's full-screen dialog): the top bar on the ground, × at its start, the title, its one action
 * at its end (« Enregistrer »); the form scrolling under it, a hairline once it has gone under; and, for
 * a form whose actions are its foot (a timer's « Enregistrer » and « Démarrer »), the phone's
 * `FormFoot`. It lies in a `Layer` that is `full` there; from 720px the form keeps its dialog.
 */
import type { FormEvent, ReactNode } from 'react';

import { t } from '@unlease/core/i18n';

import { IconButton } from '@shared/ui/components/IconButton';
import { useScrollEdges } from '@shared/ui/components/scrollEdges';
import phone from '../phone.module.css';

interface Props {
  readonly title: string;
  readonly titleId: string;
  readonly onClose: () => void;
  /** The bar's one action, at its end. */
  readonly action?: ReactNode;
  /** The actions kept at the foot. */
  readonly foot?: ReactNode;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** The body's own class (its gap). */
  readonly bodyClassName?: string;
  readonly children: ReactNode;
}

export function EditorPage({ title, titleId, onClose, action, foot, onSubmit, bodyClassName, children }: Props) {
  const edges = useScrollEdges({ top: true });
  return (
    // The checks are the form's own (`useForm`): never the browser's bubbles.
    <form className={phone.page} data-foot={foot ? '' : undefined} onSubmit={onSubmit} noValidate>
      <div className={phone.bar}>
        <IconButton icon="close" label={t('Close')} onClick={onClose} />
        <h2 id={titleId} className={`${phone.barTitle} t-title`}>
          {title}
        </h2>
        {action}
      </div>
      <div ref={edges} className={bodyClassName ? `${phone.body} ${bodyClassName}` : phone.body}>
        {children}
      </div>
      {foot ? <div className={phone.foot}>{foot}</div> : null}
    </form>
  );
}
