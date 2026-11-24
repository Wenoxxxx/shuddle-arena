import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { prefetchPictures, refreshPictures, setPictureViewer } from '../../hooks/use-picture-url';
import UserAvatar from './UserAvatar';
import { profileApi } from '../../lib/api';

afterEach(() => { cleanup(); setPictureViewer(crypto.randomUUID()); vi.restoreAllMocks(); });

const picture = () => document.querySelector('img');

describe('user avatar', () => {
  it('shows the initials when the viewer may not see the picture', async () => {
    vi.spyOn(profileApi, 'pictureUrl').mockRejectedValue(Object.assign(new Error('This profile picture is outside your account scope'), { status: 403 }));
    render(<UserAvatar subjectId="user-1" name="Juan Dela Cruz" />);
    // A 403 is the normal case for another user's picture, so it must fail silently.
    await waitFor(() => expect(profileApi.pictureUrl).toHaveBeenCalledWith('user-1', 'thumb', undefined));
    expect(await screen.findByText('JC')).toBeTruthy();
    expect(picture()).toBeNull();
  });

  it('shows the picture once the signed link arrives', async () => {
    vi.spyOn(profileApi, 'pictureUrl').mockResolvedValue('/api/profile/pictures/user-1/content?token=x');
    render(<UserAvatar subjectId="user-1" name="Juan Dela Cruz" />);
    await waitFor(() => expect(picture()).toBeTruthy());
    expect(picture().getAttribute('src')).toContain('/profile/pictures/user-1/content');
    expect(screen.queryByText('JC')).toBeNull();
  });

  it('shows a prefetched picture on first render and requests it once', async () => {
    const request = vi.spyOn(profileApi, 'pictureUrl').mockResolvedValue('/one');
    await prefetchPictures(['user-1']);
    render(<><UserAvatar subjectId="user-1" name="Juan Dela Cruz" /><UserAvatar subjectId="user-1" name="Juan Dela Cruz" /></>);
    expect(document.querySelectorAll('img')).toHaveLength(2);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('shows no initials while loading and updates mounted avatars after a change', async () => {
    const request = vi.spyOn(profileApi, 'pictureUrl').mockResolvedValue('/one');
    render(<UserAvatar subjectId="user-1" name="Juan Dela Cruz" />);
    expect(screen.queryByText('JC')).toBeNull();
    await waitFor(() => expect(picture()?.getAttribute('src')).toBe('/one'));
    request.mockResolvedValue('/two');
    await refreshPictures('user-1');
    await waitFor(() => expect(picture().getAttribute('src')).toBe('/two'));
  });

  it('drops a picture that arrives after the account changed', async () => {
    let arrive;
    const request = vi.spyOn(profileApi, 'pictureUrl').mockReturnValue(new Promise(resolve => { arrive = resolve; }));
    const pending = prefetchPictures(['user-1']);
    setPictureViewer('someone-else');
    arrive('/private');
    await pending;
    request.mockResolvedValue('');
    render(<UserAvatar subjectId="user-1" name="Juan Dela Cruz" />);
    expect(await screen.findByText('JC')).toBeTruthy();
    expect(picture()).toBeNull();
  });

  it('falls back to initials when the image fails to load', async () => {
    vi.spyOn(profileApi, 'pictureUrl').mockResolvedValue('/api/profile/pictures/user-1/content?token=x');
    render(<UserAvatar subjectId="user-1" name="Juan Dela Cruz" />);
    await waitFor(() => expect(picture()).toBeTruthy());
    picture().dispatchEvent(new Event('error'));
    await waitFor(() => expect(screen.getByText('JC')).toBeTruthy());
  });
});
