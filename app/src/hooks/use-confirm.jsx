import { useCallback, useEffect, useRef, useState } from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import ConfirmDialog from '../components/shared/ConfirmDialog';
import { inPageStepState } from './use-url-step';

let nextDialogId = 0;

const DEFAULTS = { confirmLabel: 'Confirm', cancelLabel: 'Keep', tone: 'accent' };

const dialogProps = pending => ({
  open: Boolean(pending),
  title: pending?.title ?? 'Are you sure?',
  message: pending?.message ?? '',
  confirmLabel: pending?.confirmLabel,
  cancelLabel: pending?.cancelLabel,
  tone: pending?.tone,
});

/**
 * `const [requestConfirm, confirmDialog] = useConfirm()` then render `{confirmDialog}`.
 * The open dialog has its own history entry, so the browser's Back closes it (as "Keep") instead of leaving the page.
 */
export function useConfirm() {
  // Outside a router (components rendered alone in unit tests) there is no history to use, so the dialog only
  // lives in state. A mounted component never moves in or out of a router, so the choice keeps hook order stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  return useInRouterContext() ? useHistoryConfirm() : useLocalConfirm();
}

function useLocalConfirm() {
  const [pending, setPending] = useState(null);
  const request = useCallback(options => new Promise(resolve => {
    setPending({ ...DEFAULTS, ...options, resolve });
  }), []);
  const settle = value => {
    setPending(current => {
      current?.resolve(value);
      return null;
    });
  };
  return [request, <ConfirmDialog {...dialogProps(pending)} onClose={() => settle(false)} onConfirm={() => settle(true)} />];
}

function useHistoryConfirm() {
  const [pending, setPending] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  // { id, resolve, result, shown, settled }: kept outside state so the answer survives the history step that closes the dialog.
  const open = useRef(null);

  const request = useCallback(options => new Promise(resolve => {
    nextDialogId += 1;
    const id = `confirm-${nextDialogId}`;
    open.current = { id, resolve, result: false, shown: false };
    setPending({ ...DEFAULTS, ...options });
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      state: inPageStepState(location.state, { confirmDialog: id }),
    });
  }), [location, navigate]);

  const finish = useCallback(() => {
    const current = open.current;
    if (!current) return;
    open.current = null;
    setPending(null);
    current.resolve(current.result);
  }, []);

  useEffect(() => {
    const current = open.current;
    if (!current) return;
    if (location.state?.confirmDialog === current.id) current.shown = true;
    // The dialog's entry is gone: Back was pressed, or a button below stepped back.
    else if (current.shown) finish();
  }, [location, finish]);

  // Resolve only after stepping off the dialog's entry, so a navigation the caller makes next is not undone by it.
  const settle = value => {
    const current = open.current;
    // The first answer wins; a close event fired while stepping back must not turn a confirm into "Keep".
    if (!current || current.settled) return;
    current.settled = true;
    current.result = value;
    if (location.state?.confirmDialog === current.id) navigate(-1);
    else finish();
  };

  return [request, <ConfirmDialog {...dialogProps(pending)} onClose={() => settle(false)} onConfirm={() => settle(true)} />];
}
