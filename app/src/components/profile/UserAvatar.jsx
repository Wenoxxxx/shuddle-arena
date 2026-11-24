import { useState } from 'react';
import { usePictureUrl } from '../../hooks/use-picture-url';
import { Skeleton } from '../ui/skeleton';
import InitialsAvatar from './InitialsAvatar';

/**
 * Avatar for a user: the picture, or initials when there is none or the viewer may not see it,
 * because a 403 is the normal case for another user's picture.
 * @param {{subjectId?: string, name?: string, profile?: object, size?: 'thumb' | 'full', entryId?: string, className?: string, fallback?: import('react').ReactNode}} props - Subject, name, profile, picture size, registration scope, sizing classes and a replacement for the initials.
 * @returns {import('react').ReactElement} The avatar.
 */
export default function UserAvatar({ subjectId, name, profile, size = 'thumb', entryId, className = 'size-9 text-xs', fallback }) {
  const { url, loading, key } = usePictureUrl(subjectId, { size, entryId });
  const [brokenKey, setBrokenKey] = useState(null);
  // Initials here would flash before the picture.
  if (loading) return <Skeleton className={`shrink-0 rounded-full ${className}`} />;
  if (!url || brokenKey === key) return fallback ?? <InitialsAvatar name={name} profile={profile} className={className} />;
  return <img src={url} alt="" decoding="sync" onError={() => setBrokenKey(key)} className={`shrink-0 rounded-full object-cover ${className}`} />;
}
