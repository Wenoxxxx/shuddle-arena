import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { profileApi } from '../../lib/api';
import { setPictureViewer } from '../../hooks/use-picture-url';
import InitialsAvatar from './InitialsAvatar';
import PrivatePicture from './PrivatePicture';

afterEach(() => { cleanup(); setPictureViewer(crypto.randomUUID()); vi.restoreAllMocks(); });

it('uses fixed initials for public players and never requests their pictures', () => {
  const link = vi.spyOn(profileApi, 'pictureUrl');
  render(<InitialsAvatar name="Santos, Juan M. Jr." />);
  expect(screen.getByText('JS').className).toContain('shrink-0');
  expect(screen.queryByRole('img')).toBeNull();
  expect(link).not.toHaveBeenCalled();
});

it('uploads, replaces and removes a managed picture and falls back if the image fails', async () => {
  const profile = { firstName: 'Juan', lastName: 'Santos', suffix: 'Jr.' };
  let url = '';
  vi.spyOn(profileApi, 'pictureUrl').mockImplementation(async () => url);
  const upload = vi.spyOn(profileApi, 'uploadPicture').mockImplementation(async () => { url = '/signed-picture'; });
  vi.spyOn(profileApi, 'removePicture').mockImplementation(async () => { url = ''; });
  render(<PrivatePicture subjectId="managed" profile={profile} editable />);
  expect(await screen.findByText('JS')).toBeTruthy();
  const file = new File(['picture'], 'picture.jpg', { type: 'image/jpeg' });
  const choose = () => fireEvent.change(screen.getByLabelText('Profile picture file'), { target: { files: [file] } });
  choose();
  let dialog = await screen.findByRole('dialog', { name: 'Upload a profile picture?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
  expect(upload).not.toHaveBeenCalled();
  choose();
  dialog = await screen.findByRole('dialog', { name: 'Upload a profile picture?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Upload picture' }));
  const image = await screen.findByRole('img', { name: 'Profile picture' });
  expect(upload).toHaveBeenCalledWith('managed', file);
  fireEvent.error(image);
  expect(screen.getByText('JS')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile picture' }));
  expect(await screen.findByRole('button', { name: 'Replace picture' })).toBeTruthy();
  choose();
  dialog = await screen.findByRole('dialog', { name: 'Replace the profile picture?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Replace picture' }));
  await screen.findByRole('img');
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile picture' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Remove picture' }));
  dialog = await screen.findByRole('dialog', { name: 'Remove the profile picture?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove picture' }));
  await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
  expect(profileApi.removePicture).toHaveBeenCalledWith('managed');
  expect(screen.getByText('JS')).toBeTruthy();
});
