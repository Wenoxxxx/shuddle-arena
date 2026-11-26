import { useParams } from 'react-router-dom';
import { LEGAL_DOCUMENTS } from '../../lib/legal-documents';
import { LegalDocumentBody } from '../../components/legal/LegalDocument';

/** Public page that shows the Terms of Service or the Privacy Policy. */
export default function Legal() {
  const { doc } = useParams();
  const document = LEGAL_DOCUMENTS[doc];
  if (!document) return <p className="arena-container py-16 text-brand-text-mute">This document does not exist.</p>;
  return (
    <article className="arena-container py-16">
      <h1 className="font-display text-3xl font-semibold">{document.title}</h1>
      <p className="mt-2 text-sm text-brand-text-mute">Version {document.version} · AAGO Systems</p>
      <div className="mt-8 max-w-3xl">
        <LegalDocumentBody document={document} />
      </div>
    </article>
  );
}
