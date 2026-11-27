import { useState } from 'react';
import { Button } from '../components/ui/Button';
import { useAuth } from '../app/auth';
import { preparedByLabel } from './pdf-report';
import { saveReportToDrive } from './report-drive';

/** Pages call requestDownload to ask whether to download too, or saveToDrive to skip the prompt; `onSaved` runs after the prompt saves. */
export function useReportDownload() {
  // Every report PDF names the signed-in user who generated it, for accountability.
  const preparedBy = preparedByLabel(useAuth().currentUser);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);

  const choose = async mode => {
    const { onSaved, ...options } = pending ?? {};
    setPending(null);
    if (mode === 'cancel') return;
    // `at` tells pages a new save finished even when the message repeats.
    setNotice({ ...await saveReportToDrive(options, { keepLocal: mode === 'both' }), at: Date.now() });
    onSaved?.();
  };

  const dialog = pending && (
    <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget) setPending(null); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="report-download-title" aria-describedby="report-download-description" onKeyDown={event => { if (event.key === 'Escape') setPending(null); }} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <h2 id="report-download-title" className="font-display text-xl font-bold text-foreground">Save this report?</h2>
        <p id="report-download-description" className="mt-2 text-sm text-brand-text-mute">Download the PDF to this device and save a copy to Google Drive.</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => choose('cancel')}>Cancel</Button>
          <Button type="button" className="w-full bg-brand-accent text-white hover:bg-[#094d12] sm:w-auto" onClick={() => choose('both')}>Download and save to Drive</Button>
        </div>
      </div>
    </div>
  );

  return {
    requestDownload: options => setPending({ ...options, preparedBy }),
    saveToDrive: options => saveReportToDrive({ ...options, preparedBy }).then(result => setNotice({ ...result, at: Date.now() })),
    notice,
    dialog,
  };
}
