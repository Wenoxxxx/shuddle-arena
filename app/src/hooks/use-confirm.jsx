import { useCallback, useState } from 'react';
import ConfirmDialog from '../components/shared/ConfirmDialog';

/** `const [requestConfirm, confirmDialog] = useConfirm()` then render `{confirmDialog}`. */
export function useConfirm() {
  const [pending, setPending] = useState(null);
  const request = useCallback(options => new Promise(resolve => {
    setPending({ confirmLabel: 'Confirm', cancelLabel: 'Keep', tone: 'accent', ...options, resolve });
  }), []);
  const settle = value => {
    setPending(current => {
      current?.resolve(value);
      return null;
    });
  };
  const dialog = (
    <ConfirmDialog
      open={Boolean(pending)}
      title={pending?.title ?? 'Are you sure?'}
      message={pending?.message ?? ''}
      confirmLabel={pending?.confirmLabel}
      cancelLabel={pending?.cancelLabel}
      tone={pending?.tone}
      onClose={() => settle(false)}
      onConfirm={() => settle(true)}
    />
  );
  return [request, dialog];
}
