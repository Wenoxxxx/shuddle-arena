import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { LEGAL_DOCUMENTS } from '../../lib/legal-documents';

/** Render the sections of a legal document. */
export function LegalDocumentBody({ document }) {
  return (
    <div className="grid gap-5">
      {document.sections.map(section => (
        <section key={section.heading}>
          <h3 className="font-display text-base font-semibold text-foreground">{section.heading}</h3>
          {section.paragraphs.map(paragraph => (
            <p key={paragraph} className="mt-2 text-sm leading-relaxed text-muted-foreground">{paragraph}</p>
          ))}
        </section>
      ))}
    </div>
  );
}

/**
 * Show the Terms of Service or Privacy Policy in a scrollable modal.
 * @param {{document: 'terms' | 'privacy', open: boolean, onOpenChange: (open: boolean) => void}} props - Document to show and dialog state.
 * @returns {import('react').ReactElement | null} The modal, or nothing for an unknown document.
 */
export default function LegalDialog({ document: name, open, onOpenChange }) {
  const document = LEGAL_DOCUMENTS[name];
  if (!document) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{document.title}</DialogTitle>
          <DialogDescription>Version {document.version} · AAGO Systems</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[60vh] overflow-y-auto">
          <LegalDocumentBody document={document} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
