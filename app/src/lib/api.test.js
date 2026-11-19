import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, authApi, dashboardPath, notificationApi } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('API client contract', () => {
  it('marks an invite notification as read', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetch);
    await notificationApi.markRead('invite-id');
    expect(fetch).toHaveBeenCalledWith('/api/notifications/invite-id', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ read: true }),
    }));
  });
  it('sends cookies and JSON instead of a client-assigned role on login', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { roles: ['player'] } }) });
    vi.stubGlobal('fetch', fetch);
    const result = await authApi.login({ email: 'player@example.com', password: 'sample-password' });
    expect(result.data.roles).toEqual(['player']);
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/login');
    expect(fetch.mock.calls[0][1].credentials).toBe('include');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: 'player@example.com', password: 'sample-password' });
  });
  it('exposes server errors and handles an empty logout response', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: { code: 'CONFLICT', message: 'Slot taken' } }) }).mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetch);
    await expect(apiRequest('/bookings', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 409, code: 'CONFLICT', message: 'Slot taken' });
    await expect(authApi.logout()).resolves.toBeNull();
  });
  it.each([
    [502, ''],
    [503, '<html>Service unavailable</html>'],
    [200, '<html>Frontend instead of API</html>'],
  ])('rejects non-JSON responses without losing HTTP status %s', async (status, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status })));
    await expect(authApi.login({ email: 'player@example.com', password: 'sample-password' }))
      .rejects.toMatchObject({ status });
  });
  it('routes to a workspace using server-issued roles', () => {
    expect(dashboardPath({ roles: ['player', 'staff'] })).toBe('/staff/dashboard');
    expect(dashboardPath({ roles: ['court_owner'] })).toBe('/court-owner/dashboard');
    expect(dashboardPath(null)).toBe('/auth/login');
  });
});
