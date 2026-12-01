import { driveApi } from './api';
import { createReportPdf, reportFileName } from './pdf-report';

/** Save a generated PDF to Google Drive; keepLocal also downloads it, and failures always download it. */
export async function saveReportToDrive({ type, ...options }, { keepLocal = false } = {}) {
  const filename = reportFileName(options.filename ?? options.title);
  const doc = createReportPdf(options);
  if (keepLocal) doc.save(filename);
  try {
    const { data } = await driveApi.saveReport(filename, type, doc.output('blob'));
    return { message: keepLocal ? 'Saved to Google Drive and downloaded.' : 'Saved to Google Drive.', folderUrl: data.folderUrl };
  } catch (error) {
    if (!keepLocal) doc.save(filename);
    // The API disconnects Drive when Google rejects the stored token, so say that instead of a generic failure.
    const reason = error.code === 'DRIVE_NOT_CONNECTED'
      ? (error.message?.includes('expired') ? 'Google Drive access expired. Reconnect Google Drive in your profile.' : 'Connect Google Drive in your profile to save reports.')
      : 'Could not save to Google Drive.';
    return { message: `${reason} The PDF was downloaded.` };
  }
}
