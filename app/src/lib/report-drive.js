import { driveApi } from './api';
import { createReportPdf, reportFileName } from './pdf-report';

/** Save a generated PDF to the user's Google Drive; download it locally when Drive is unavailable. */
export async function saveReportToDrive({ type, ...options }) {
  const filename = reportFileName(options.filename ?? options.title);
  const doc = createReportPdf(options);
  try {
    const { data } = await driveApi.saveReport(filename, type, doc.output('blob'));
    return { message: 'Saved to Google Drive.', folderUrl: data.folderUrl };
  } catch (error) {
    doc.save(filename);
    const reason = error.code === 'DRIVE_NOT_CONNECTED'
      ? 'Connect Google Drive in your profile to save reports.'
      : 'Could not save to Google Drive.';
    return { message: `${reason} The PDF was downloaded instead.` };
  }
}
