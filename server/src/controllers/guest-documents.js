import { fail } from '../utils/http.js';
import { guestDocumentUrl as issueGuestDocumentUrl, guestDocumentContent as streamGuestDocumentContent } from '../services/guest-documents.js';

/** Manager/Super Admin signed access to tournament-scoped guest documents. */
export async function guestDocumentUrl({ models, config, viewer, documentId }) {
  const document = await models.guest_documents.findById(documentId).lean();
  if (!document) fail(404, 'NOT_FOUND', 'Guest document not found');
  const entry = await models.tournament_registrations.findById(document.entryId).select('tournamentId').lean();
  if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
  return issueGuestDocumentUrl({ models, config, viewer, entry, document });
}

export async function guestDocumentContent({ models, connection, config, viewer, documentId, token, res }) {
  return streamGuestDocumentContent({ models, connection, config, viewer, documentId, token, res });
}
