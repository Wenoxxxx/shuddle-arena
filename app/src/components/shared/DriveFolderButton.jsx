import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Link2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { driveApi } from '../../lib/api';

// Connections made before the folder link was stored fall back to a Drive search for the folder name.
const FALLBACK_URL = 'https://drive.google.com/drive/search?q=%22shuddle-arena%20reports%22';

/**
 * Opens the user's "shuddle-arena reports" Drive folder in a new tab. Until Drive is connected it renders nothing,
 * or a link to `connectPath` (the page with the connect button) when given.
 * Pass `status` (from driveApi.status) when the page already has it; otherwise the button fetches it,
 * again whenever `refreshKey` changes (a failed save can disconnect Drive).
 */
export default function DriveFolderButton({ status: given, connectPath, refreshKey, className = '', ...props }) {
  const [fetched, setFetched] = useState(null);
  const status = given ?? fetched;

  useEffect(() => {
    if (given !== undefined) return undefined;
    let active = true;
    driveApi.status().then(({ data }) => { if (active) setFetched(data); })
      .catch(() => { /* No Drive status means no button; reports still download locally. */ });
    return () => { active = false; };
  }, [given, refreshKey]);

  if (!status?.connected) {
    if (!status || !connectPath) return null;
    return <Button variant="outline" nativeButton={false} className={className} render={<Link to={connectPath} />} {...props}><Link2 aria-hidden="true" /> Connect Google Drive</Button>;
  }
  return <Button variant="outline" nativeButton={false} className={`hover:border-brand-accent/60 hover:text-brand-accent ${className}`}
    render={<a href={status.folderUrl || FALLBACK_URL} target="_blank" rel="noopener noreferrer" />} {...props}>
    <ExternalLink aria-hidden="true" /> Open Drive folder<span className="sr-only"> (opens in a new tab)</span>
  </Button>;
}
