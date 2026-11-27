import { useId, useRef, useState } from 'react';
import { ImageUp, Loader2, Pencil, Trash2 } from 'lucide-react';
import { profileApi } from '../../lib/api';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { refreshPictures, usePictureUrl } from '../../hooks/use-picture-url';
import { Skeleton } from '../ui/skeleton';
import InitialsAvatar from './InitialsAvatar';
import { useConfirm } from '../../hooks/use-confirm';

const menuItem = 'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-50';

/** Profile picture (signed URL) with initials fallback; `editable` adds a pencil button for upload, replace and remove. */
export default function PrivatePicture({ subjectId, entryId, profile, editable = false, size = 'thumb', className = '' }) {
  const { url, error: urlError, loading, key } = usePictureUrl(subjectId, { size, entryId });
  const [brokenKey, setBrokenKey] = useState(null);
  const failed = brokenKey === key;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const input = useRef(null);
  const hint = useId();
  const dimensions = size === 'full' ? 'size-24 text-2xl ring-4 ring-card' : 'size-12 text-base';

  async function change(file) {
    setError('');
    if (file && file.size > 5 * 1024 * 1024) { setError('Choose an image of 5 MB or less.'); return; }
    if (!await requestConfirm(file
      ? { title: url ? 'Replace the profile picture?' : 'Upload a profile picture?', message: `Use ${file.name} as the profile picture.`, confirmLabel: url ? 'Replace picture' : 'Upload picture' }
      : { title: 'Remove the profile picture?', message: 'The profile will display initials in place of the picture.', confirmLabel: 'Remove picture', tone: 'danger' })) return;
    setBusy(true);
    try {
      if (file) await profileApi.uploadPicture(subjectId, file);
      else await profileApi.removePicture(subjectId);
      await refreshPictures(subjectId);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
    {confirmDialog}
    <div className="relative w-fit shrink-0">
      {url && !failed
        ? <img src={url} alt="Profile picture" decoding="sync" onError={() => setBrokenKey(key)}
            className={`shrink-0 rounded-full object-cover ${dimensions}`} />
        : loading ? <Skeleton className={`shrink-0 rounded-full ${dimensions}`} /> : <InitialsAvatar profile={profile} name={profile?.name} className={dimensions} />}
      {editable && subjectId && <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger render={<button type="button" aria-label="Edit profile picture" disabled={busy}
          className="absolute -bottom-0.5 -right-0.5 grid size-8 place-items-center rounded-full border-2 border-card bg-brand-accent text-white shadow-sm transition-colors hover:bg-[#094d12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-70" />}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={8} className="w-60 gap-0.5 p-1.5">
          <button type="button" aria-describedby={hint} disabled={busy} className={menuItem}
            onClick={() => { setMenuOpen(false); input.current?.click(); }}>
            <ImageUp size={16} aria-hidden="true" className="text-muted-foreground" />{url ? 'Replace picture' : 'Upload picture'}
          </button>
          {url && <button type="button" disabled={busy} className={`${menuItem} text-destructive`}
            onClick={() => { setMenuOpen(false); void change(null); }}>
            <Trash2 size={16} aria-hidden="true" />Remove picture
          </button>}
          <p id={hint} className="border-t border-border px-2.5 pb-1 pt-2 text-xs text-muted-foreground">JPG, PNG or WebP, up to 5 MB.</p>
        </PopoverContent>
      </Popover>}
    </div>
    {/* Outside the popover so it stays mounted after the menu closes. */}
    {editable && subjectId && <input ref={input} type="file" aria-label="Profile picture file" hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) void change(file);
    }} />}
    {error && <p role="alert" className="max-w-xs break-words text-xs text-destructive">{error}</p>}
    {urlError && <p role="alert" className="max-w-xs break-words text-xs text-destructive">{urlError}</p>}
  </div>;
}
