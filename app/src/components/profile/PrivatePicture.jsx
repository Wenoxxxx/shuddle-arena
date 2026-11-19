import { useEffect, useId, useRef, useState } from 'react';
import { profileApi } from '../../lib/api';
import InitialsAvatar from './InitialsAvatar';

export default function PrivatePicture({ subjectId, entryId, profile, editable = false, size = 'thumb' }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const input = useRef(null);
  const hint = useId();
  const dimensions = size === 'full' ? 'size-24 text-2xl' : 'size-12 text-base';
  useEffect(() => {
    let active = true;
    if (subjectId) profileApi.pictureUrl(subjectId, size, entryId)
      .then(value => { if (active) { setUrl(value); setFailed(false); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [subjectId, entryId, size, revision]);

  async function change(file) {
    setError('');
    if (file && file.size > 5 * 1024 * 1024) { setError('Choose an image of 5 MB or less.'); return; }
    setBusy(true);
    try {
      if (file) await profileApi.uploadPicture(subjectId, file);
      else await profileApi.removePicture(subjectId);
      setUrl('');
      setRevision(value => value + 1);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    {url && !failed
      ? <img src={url} crossOrigin="use-credentials" referrerPolicy="no-referrer" alt="Profile picture" onError={() => setFailed(true)}
          className={`shrink-0 rounded-full object-cover ${dimensions}`} />
      : <InitialsAvatar profile={profile} name={profile?.name} className={dimensions} />}
    {editable && subjectId && <div className="min-w-0 text-xs">
      <div className="flex flex-wrap gap-3">
        <button type="button" aria-describedby={hint} disabled={busy} onClick={() => input.current?.click()} className="font-medium underline">
          {url ? 'Replace picture' : 'Upload picture'}
        </button>
        {url && <button type="button" disabled={busy} onClick={() => change(null)} className="font-medium text-destructive underline">Remove picture</button>}
      </div>
      <input ref={input} type="file" aria-label="Profile picture file" hidden accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void change(file);
      }} />
      <p id={hint} className="mt-1 text-muted-foreground">JPG, PNG or WebP, up to 5 MB.</p>
    </div>}
    {error && <p role="alert" className="w-full break-words text-xs text-destructive">{error}</p>}
  </div>;
}
