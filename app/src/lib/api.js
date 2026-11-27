const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

/** Send JSON with the session cookie; reject unsuccessful responses. */
export async function apiRequest(path, { method = 'GET', body, signal, contentType = 'application/json', blob = false, version } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = method === 'GET'
    ? { Accept: 'application/json' }
    : { Accept: 'application/json', ...(isFormData ? {} : { 'Content-Type': contentType }) };
  const response = await fetch(`${API_URL}${path}`, {
    method, credentials: 'include', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    // The updatedAt the editor loaded; the API rejects the write when the record changed since.
    headers: version ? { ...headers, 'X-Record-Version': version } : headers,
    ...(method === 'GET' ? {} : { body: body instanceof Blob || isFormData ? body : JSON.stringify(body ?? {}) }),
  });
  if (response.status === 204) return null;
  if (blob && response.ok) return response.blob();
  let payload;
  try {
    payload = await response.json();
  } catch {
    const error = new Error(response.ok
      ? 'The API returned an invalid response. Check the API URL.'
      : 'The API is unavailable. Check that MongoDB and the backend are running.');
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const validationDetails = Array.isArray(payload.error?.details)
      ? payload.error.details.map(({ path, message }) => `${(path ?? []).join('.') || 'request'}: ${message}`).join('; ')
      : null;
    const error = new Error(validationDetails ? `${payload.error?.message || 'Request failed'} — ${validationDetails}` : payload.error?.message || 'Request failed');
    error.status = response.status;
    error.code = payload.error?.code;
    error.details = payload.error?.details;
    throw error;
  }
  return payload;
}

/** Message for a page whose record failed to load; a deleted record (often opened from a notification) reads as gone, not broken. */
export function pageErrorMessage(error) {
  return error?.status === 404 ? 'This page is no longer available.' : error?.message;
}

export const authApi = {
  googleUrl: role => `${API_URL}/auth/google${role ? `?role=${encodeURIComponent(role)}` : ''}`,
  googleStatus: () => apiRequest('/auth/google/status'),
  recaptcha: () => apiRequest('/auth/recaptcha'),
  pendingGoogle: () => apiRequest('/auth/google/pending'),
  requestGoogleCode: () => apiRequest('/auth/google/request-code', { method: 'POST', body: {} }),
  verifyGoogleCode: code => apiRequest('/auth/google/verify-code', { method: 'POST', body: { code } }),
  completeGoogle: (role, password, suffix, termsVersion) => apiRequest('/auth/google/complete', { method: 'POST', body: { role, password, ...(suffix && { suffix }), ...(termsVersion && { termsVersion }) } }),
  me: () => apiRequest('/auth/me'),
  emailAvailable: email => apiRequest('/auth/email-available', { method: 'POST', body: { email } }),
  requestSignupCode: (email, recaptchaToken) => apiRequest('/auth/signup/request-code', { method: 'POST', body: { email, ...(recaptchaToken ? { recaptchaToken } : {}) } }),
  signup: body => apiRequest('/auth/signup', { method: 'POST', body }),
  login: body => apiRequest('/auth/login', { method: 'POST', body }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  forgotPassword: (email, recaptchaToken) => apiRequest('/auth/forgot-password', { method: 'POST', body: { email, ...(recaptchaToken ? { recaptchaToken } : {}) } }),
  resetPassword: body => apiRequest('/auth/reset-password', { method: 'POST', body }),
};

export const integrationApi = {
  list: () => apiRequest('/auth/integrations'),
  history: () => apiRequest('/auth/integrations/history'),
  status: () => apiRequest('/auth/integrations/status'),
  requestOtp: (force = false, purpose) => apiRequest('/auth/integrations/request-otp', { method: 'POST', body: { ...(force ? { force: true } : {}), ...(purpose ? { purpose } : {}) } }),
  resetDefaults: () => apiRequest('/auth/integrations/reset-defaults', { method: 'POST' }),
  verifyOtp: code => apiRequest('/auth/integrations/verify-otp', { method: 'POST', body: { code } }),
  verifyPin: pin => apiRequest('/auth/integrations/verify-pin', { method: 'POST', body: { pin } }),
  pinStatus: () => apiRequest('/auth/admin-pin'),
  setPin: body => apiRequest('/auth/admin-pin', { method: 'PUT', body }),
  setGoogle: body => apiRequest('/auth/integrations/google', { method: 'PATCH', body: typeof body === 'boolean' ? { enabled: body } : body }),
  setEnabled: (key, enabled) => apiRequest(`/auth/integrations/${key}`, { method: 'PATCH', body: { enabled } }),
  setResend: body => apiRequest('/auth/integrations/resend', { method: 'PATCH', body }),
  setRecaptcha: body => apiRequest('/auth/integrations/recaptcha', { method: 'PATCH', body }),
  setLeaflet: body => apiRequest('/auth/integrations/leaflet', { method: 'PATCH', body }),
};

export const driveApi = {
  status: () => apiRequest('/drive/status'),
  disconnect: () => apiRequest('/drive', { method: 'DELETE' }),
  connectUrl: `${API_URL}/drive/connect`,
  saveReport: (filename, type, pdf) => apiRequest(`/drive/reports?${new URLSearchParams({ filename, type })}`, { method: 'POST', body: pdf, contentType: 'application/pdf' }),
};

export const staffReportApi = {
  path: (type, params) => `/staff/reports/${type}?${new URLSearchParams(params)}`,
  csv: (type, params) => apiRequest(staffReportApi.path(type, { ...params, format: 'csv' }), { blob: true }),
};

export const bookingApi = {
  summary: month => apiRequest(`/bookings/summary?month=${month}`),
  walkIn: body => apiRequest('/bookings/walk-in', { method: 'POST', body }),
  confirmPayment: id => apiRequest(`/bookings/${encodeURIComponent(id)}/payment/confirm`, { method: 'POST', body: {} }),
  setColor: (id, color) => apiRequest(`/bookings/${encodeURIComponent(id)}/color`, { method: 'PATCH', body: { color } }),
  reschedule: (id, body, version) => apiRequest(`/bookings/${encodeURIComponent(id)}`, { method: 'PATCH', body, version }),
  cancel: (id, reason) => apiRequest(`/bookings/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', body: { reason } }),
};

export const courtApi = {
  list: () => apiRequest('/courts/all'),
  create: body => apiRequest('/courts', { method: 'POST', body }),
  add: () => apiRequest('/courts/auto-number', { method: 'POST', body: {} }),
  setHours: (id, body, version) => apiRequest(`/courts/${encodeURIComponent(id)}/hours`, { method: 'PATCH', body, version }),
  setStatus: (id, body, version) => apiRequest(`/courts/${encodeURIComponent(id)}/status`, { method: 'PATCH', body, version }),
  update: (id, body, version) => apiRequest(`/courts/${encodeURIComponent(id)}`, { method: 'PATCH', body, version }),
  setRate: (id, hourlyRate, version) => apiRequest(`/courts/${encodeURIComponent(id)}/rate`, { method: 'PATCH', body: { hourlyRate }, version }),
  setAllRates: hourlyRate => apiRequest('/courts/rates', { method: 'PATCH', body: { hourlyRate } }),
  remove: id => apiRequest(`/courts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export const staffApi = {
  list: () => apiRequest('/staff'),
  update: (id, body) => apiRequest(`/facility-staff/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
};

export const leafletApi = {
  get: () => apiRequest('/auth/leaflet'),
};

export const adminApi = {
  users: (page = 1, limit = 10) => apiRequest(`/admin/users?page=${page}&limit=${limit}`),
  userStats: () => apiRequest('/admin/users/stats'),
  updateUser: (id, body, version) => apiRequest(`/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body, version }),
  deleteUser: (id, body) => apiRequest(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE', body }),
  audit: (params = {}) => apiRequest(`/admin/audit?${new URLSearchParams({ limit: 25, ...params })}`),
  courts: () => apiRequest('/admin/courts'),
  createCourt: body => apiRequest('/admin/courts', { method: 'POST', body }),
  setCourtRate: (courtId, hourlyRate, version) => apiRequest(`/admin/courts/${encodeURIComponent(courtId)}/rate`, { method: 'PATCH', body: { hourlyRate }, version }),
  setAllCourtRates: hourlyRate => apiRequest('/admin/courts/rates', { method: 'PATCH', body: { hourlyRate } }),
  setCourtStatus: (courtId, body, version) => apiRequest(`/admin/courts/${encodeURIComponent(courtId)}/status`, { method: 'PATCH', body, version }),
  tournaments: (params = {}) => apiRequest(`/admin/tournaments?${new URLSearchParams(params)}`),
  overview: () => apiRequest('/admin/overview'),
  reports: params => apiRequest(`/admin/reports?${new URLSearchParams(params)}`),
  reportCsv: params => apiRequest(`/admin/reports?${new URLSearchParams({ ...params, format: 'csv' })}`, { blob: true }),
  staff: () => apiRequest('/admin/staff'),
  inviteStaff: body => apiRequest('/admin/staff/invite', { method: 'POST', body }),
  setStaffStatus: (id, body) => apiRequest(`/admin/staff/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),
  owners: () => apiRequest('/admin/owners'),
  inviteOwner: body => apiRequest('/admin/owners/invite', { method: 'POST', body }),
  setOwnerStatus: (id, body) => apiRequest(`/admin/owners/${encodeURIComponent(id)}/status`, { method: 'PATCH', body }),
};

/** Problems queue, scoped by the server to the caller's role. */
export const problemApi = {
  list: () => apiRequest('/problems'),
  decide: (kind, id, body) => apiRequest(`/problems/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
};

/** Resolve a workspace from server-issued roles. */
export const notificationApi = {
  list: () => apiRequest('/notifications?limit=20'),
  unreadCount: () => apiRequest('/notifications/unread-count'),
  markRead: id => apiRequest(`/notifications/${encodeURIComponent(id)}`, { method: 'PATCH', body: { read: true } }),
};

export const tournamentApi = {
  list: (params = {}) => apiRequest(`/tournaments?${new URLSearchParams(params)}`),
  mine: (params = {}) => apiRequest(`/tournaments/mine?${new URLSearchParams(params)}`),
  current: (params = {}) => apiRequest(`/organizer/current-tournament?${new URLSearchParams(params)}`),
  setCurrent: tournamentId => apiRequest('/organizer/current-tournament', { method: 'PATCH', body: { tournamentId } }),
  get: id => apiRequest(`/tournaments/${encodeURIComponent(id)}`),
  create: body => apiRequest('/tournaments', { method: 'POST', body }),
  update: (id, body, version) => apiRequest(`/tournaments/${encodeURIComponent(id)}`, { method: 'PATCH', body, version }),
  remove: id => apiRequest(`/tournaments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  archive: (id, archived) => apiRequest(`/tournaments/${encodeURIComponent(id)}/archive`, { method: 'PATCH', body: { archived } }),
  publish: id => apiRequest(`/tournaments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: 'open' } }),
  close: id => apiRequest(`/tournaments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: 'closed' } }),
  categories: id => apiRequest(`/tournaments/${encodeURIComponent(id)}/categories`),
  addCategory: (id, body) => apiRequest(`/tournaments/${encodeURIComponent(id)}/categories`, { method: 'POST', body }),
  updateCategory: (id, catId, body, version) => apiRequest(`/tournaments/${encodeURIComponent(id)}/categories/${encodeURIComponent(catId)}`, { method: 'PATCH', body, version }),
  deleteCategory: (id, catId) => apiRequest(`/tournaments/${encodeURIComponent(id)}/categories/${encodeURIComponent(catId)}`, { method: 'DELETE' }),
  cancelCategory: (id, catId, body) => apiRequest(`/tournaments/${encodeURIComponent(id)}/categories/${encodeURIComponent(catId)}/cancel`, { method: 'PATCH', body }),
  organizers: id => apiRequest(`/tournaments/${encodeURIComponent(id)}/organizers`),
  addCoManager: (id, userId) => apiRequest(`/tournaments/${encodeURIComponent(id)}/co-managers`, { method: 'POST', body: { userId } }),
  uploadPoster: (id, file) => {
    const form = new FormData();
    form.append('poster', file);
    return apiRequest(`/tournaments/${encodeURIComponent(id)}/poster`, { method: 'POST', body: form });
  },
  uploadPaymentQr: (id, file) => {
    const form = new FormData();
    form.append('qr', file);
    return apiRequest(`/tournaments/${encodeURIComponent(id)}/payment-qr`, { method: 'POST', body: form });
  },
  revokeOrganizer: (id, userId) => apiRequest(`/tournaments/${encodeURIComponent(id)}/organizers/${encodeURIComponent(userId)}/revoke`, { method: 'PATCH', body: {} }),
  searchUsers: q => apiRequest(`/users/search?${new URLSearchParams({ q })}`),
};

export const drawApi = {
  manager: (tournamentId, categoryId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw`),
  generate: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/generate`, { method: 'POST', body }),
  regenerate: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/regenerate`, { method: 'POST', body }),
  lock: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/lock`, { method: 'POST', body }),
  reset: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/reset`, { method: 'POST', body }),
  move: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/move`, { method: 'POST', body }),
  seed: (tournamentId, categoryId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/draw/seed`, { method: 'POST', body }),
  player: (tournamentId, categoryId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/draw?${new URLSearchParams({ categoryId })}`),
};

export const schedulingApi = {
  preview: (id,day) => apiRequest(`/tournaments/${id}/schedule/fit`,{method:"POST",body:day}),
  fit: (id,locked=false) => apiRequest(`/tournaments/${id}/schedule/fit?locked=${locked}`),
  configure: (id,body) => apiRequest(`/tournaments/${id}/schedule/configuration`,{method:'POST',body}),
  manager: (tournamentId, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule?${new URLSearchParams(params)}`),
  saveSettings: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/scoring-settings`, { method: 'PATCH', body }),
  addCourt: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/courts`, { method: 'POST', body }),
  generate: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/generate`, { method: 'POST', body }),
  edit: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/${encodeURIComponent(matchId)}`, { method: 'PATCH', body }),
  swap: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/swap`, { method: 'POST', body }),
  publish: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/publish`, { method: 'POST', body }),
  cancelCourt: (tournamentId, courtId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/courts/${encodeURIComponent(courtId)}/cancel`, { method: 'POST', body }),
  earliestPreview: (tournamentId, matchId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/${encodeURIComponent(matchId)}/earliest`),
  moveEarliest: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/${encodeURIComponent(matchId)}/earliest`, { method: 'POST', body }),
  player: (tournamentId, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/schedule/player?${new URLSearchParams(params)}`),
  mine: (params = {}) => apiRequest(`/my/matches?${new URLSearchParams(params)}`),
};

export const umpireManagerApi = {
  players: (tournamentId, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-players?${new URLSearchParams(params)}`),
  eligibility: (tournamentId, params) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-eligibility?${new URLSearchParams(params)}`),
  assignments: (tournamentId, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-assignments?${new URLSearchParams(params)}`),
  invite: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-assignments`, { method: 'POST', body }),
  regenerate: (tournamentId, assignmentId, body = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-assignments/${encodeURIComponent(assignmentId)}/regenerate`, { method: 'POST', body }),
  revoke: (tournamentId, assignmentId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-assignments/${encodeURIComponent(assignmentId)}/revoke`, { method: 'POST', body: {} }),
  removeAssignment: (tournamentId, assignmentId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/umpire-assignments/${encodeURIComponent(assignmentId)}`, { method: 'DELETE' }),
  assignMatch: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/umpire`, { method: 'POST', body }),
  overrideDefault: (tournamentId, matchId, body = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/default-override`, { method: 'POST', body }),
  correctMatch: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/correction`, { method: 'PATCH', body }),
  matches: params => apiRequest(`/organizer/matches?${new URLSearchParams(params)}`),
};

export const umpirePlayerApi = {
  mine: () => apiRequest('/umpire/assignments'),
  accept: id => apiRequest(`/umpire/assignments/${encodeURIComponent(id)}/accept`, { method: 'PATCH', body: {} }),
  decline: id => apiRequest(`/umpire/assignments/${encodeURIComponent(id)}/decline`, { method: 'PATCH', body: {} }),
  unlock: body => apiRequest('/umpire/unlock', { method: 'POST', body }),
  dashboard: assignmentId => apiRequest(`/umpire/dashboard?${new URLSearchParams({ assignmentId })}`),
  start: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/start`, { method: 'POST', body }),
  coinToss: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/coin-toss`, { method: 'POST', body }),
  point: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/point`, { method: 'POST', body }),
  undo: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/undo`, { method: 'POST', body }),
  resolvePrompt: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/prompt`, { method: 'POST', body }),
  withdraw: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/withdraw`, { method: 'POST', body }),
  retire: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/retire`, { method: 'POST', body }),
  startDefault: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/default-timer`, { method: 'POST', body }),
  arriveDefault: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/default-arrived`, { method: 'POST', body }),
  finalizeDefault: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/default-finalize`, { method: 'POST', body }),
  complete: (matchId, body) => apiRequest(`/umpire/matches/${encodeURIComponent(matchId)}/complete`, { method: 'POST', body }),
};

/** Organizer entry and edit of a pickleball final result (pickleball has no live scoring). */
export const pickleballResultApi = {
  record: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/result`, { method: 'POST', body }),
  edit: (tournamentId, matchId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/result`, { method: 'PATCH', body }),
};

export const historyApi = {
  list: (params = {}) => apiRequest(`/history/tournaments?${new URLSearchParams(params)}`),
  detail: id => apiRequest(`/history/tournaments/${encodeURIComponent(id)}`),
  matches: (id, categoryId, params = {}) => apiRequest(`/history/tournaments/${encodeURIComponent(id)}/categories/${encodeURIComponent(categoryId)}/matches?${new URLSearchParams(params)}`),
  myRecord: (params = {}) => apiRequest(`/players/me/record?${new URLSearchParams(params)}`),
  playerRecord: (playerId, params = {}) => apiRequest(`/players/${encodeURIComponent(playerId)}/record?${new URLSearchParams(params)}`),
};

export const reportsApi = {
  dashboard: () => apiRequest('/organizer/dashboard'),
  tournament: id => apiRequest(`/tournaments/${encodeURIComponent(id)}/report`),
  exportUrl: (id, kind) => `${API_URL}/tournaments/${encodeURIComponent(id)}/exports/${encodeURIComponent(kind)}`,
  audit: (id, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(id)}/audit?${new URLSearchParams(params)}`),
  linkEdition: (id, previousEditionId) => apiRequest(`/tournaments/${encodeURIComponent(id)}/edition`, { method: 'PATCH', body: { previousEditionId } }),
};

export const withdrawalApi = {
  info: entryId => apiRequest(`/entries/${encodeURIComponent(entryId)}/withdrawal`),
  withdraw: (entryId, body) => apiRequest(`/entries/${encodeURIComponent(entryId)}/withdraw`, { method: 'POST', body }),
  list: (params = {}) => apiRequest(`/organizer/withdrawals?${new URLSearchParams(params)}`),
  decideRequest: (entryId, body) => apiRequest(`/organizer/withdrawals/${encodeURIComponent(entryId)}/request`, { method: 'PATCH', body }),
  lateEntry: (entryId, body) => apiRequest(`/organizer/registrations/${encodeURIComponent(entryId)}/late-entry`, { method: 'POST', body }),
  postpone: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/postpone`, { method: 'POST', body }),
  cancelTournament: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/cancel`, { method: 'POST', body }),
  reopenRegistration: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/reopen-registration`, { method: 'POST', body }),
};

export const refundApi = {
  list: (params = {}) => apiRequest(`/organizer/refunds?${new URLSearchParams(params)}`),
  get: id => apiRequest(`/organizer/refunds/${encodeURIComponent(id)}`),
  decide: (id, formData) => apiRequest(`/organizer/refunds/${encodeURIComponent(id)}`, { method: 'PATCH', body: formData }),
  proofUrl: id => apiRequest(`/organizer/refunds/${encodeURIComponent(id)}/proof/url`),
};

export const resultsApi = {
  category: (tournamentId, categoryId) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/results`),
  tournament: tournamentId => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/results`),
  complete: (tournamentId, body = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/complete`, { method: 'POST', body }),
};

/** Signed-out category results for the landing guest pages; lists use useApiQuery paths. */
export const publicApi = {
  category: (tournamentId, categoryId) => apiRequest(`/public/tournaments/${encodeURIComponent(tournamentId)}/categories/${encodeURIComponent(categoryId)}/results`),
};

export const liveScoreApi = {
  tournament: (id, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(id)}/live?${new URLSearchParams(params)}`),
  match: id => apiRequest(`/matches/${encodeURIComponent(id)}/live`),
  pointLog: id => apiRequest(`/matches/${encodeURIComponent(id)}/point-log`),
  streamUrl: params => `${API_URL}/live/stream?${params instanceof URLSearchParams ? params : new URLSearchParams(params)}`,
};

export const organizerPlayersApi = {
  list: params => apiRequest(`/organizer/players?${new URLSearchParams(params)}`),
};

export const registrationApi = {
  organizer: (params = {}) => apiRequest(`/organizer/registrations?${new URLSearchParams(params)}`),
  detail: id => apiRequest(`/organizer/registrations/${encodeURIComponent(id)}`),
  decide: (id, body) => apiRequest(`/organizer/registrations/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  archive: id => apiRequest(`/organizer/registrations/${encodeURIComponent(id)}/archive`, { method: 'PATCH', body: {} }),
  cancel: (id, body) => apiRequest(`/organizer/registrations/${encodeURIComponent(id)}/cancel`, { method: 'POST', body }),
  documentUrl: (id, documentId) => apiRequest(`/organizer/registrations/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}/url`),
};

export const profileApi = {
  pictureUrl: async (id, size, entryId) => {
    const params = new URLSearchParams({ size, ...(entryId && { entryId }) });
    const { data } = await apiRequest(`/profile/pictures/${encodeURIComponent(id)}/url?${params}`);
    // Bytes are held as an object URL: the signed link expires and its response is no-store.
    return data ? URL.createObjectURL(await apiRequest(data.path, { blob: true })) : '';
  },
  uploadPicture: (id, file) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest(`/profile/pictures/${encodeURIComponent(id)}`, { method: 'POST', body });
  },
  removePicture: id => apiRequest(`/profile/pictures/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  get: () => apiRequest('/profile'),
  update: body => apiRequest('/profile', { method: 'PATCH', body }),
  teams: q => apiRequest(`/profile/teams?${new URLSearchParams({ ...(q ? { q } : {}) })}`),
  regions: () => apiRequest('/profile/address/regions'),
  provinces: regionCode => apiRequest(`/profile/address/provinces?${new URLSearchParams({ regionCode })}`),
  cities: provinceCode => apiRequest(`/profile/address/cities?${new URLSearchParams({ provinceCode })}`),
  barangays: cityCode => apiRequest(`/profile/address/barangays?${new URLSearchParams({ cityCode })}`),
  documents: () => apiRequest('/profile/documents'),
  uploadDocument: (kind, file) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest(`/profile/documents/${encodeURIComponent(kind)}`, { method: 'POST', body });
  },
  documentUrl: kind => apiRequest(`/profile/documents/${encodeURIComponent(kind)}/url`),
};

export const paymentApi = {
  entry: id => apiRequest(`/entries/${encodeURIComponent(id)}/payment`),
  submit: (id, formData) => apiRequest(`/entries/${encodeURIComponent(id)}/payment`, { method: 'POST', body: formData }),
  organizer: (params = {}) => apiRequest(`/organizer/payments?${new URLSearchParams(params)}`),
  recordManualCash: body => apiRequest('/organizer/payments/manual', { method: 'POST', body }),
  review: id => apiRequest(`/organizer/payments/${encodeURIComponent(id)}`),
  decide: (id, body) => apiRequest(`/organizer/payments/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  proofUrl: id => apiRequest(`/organizer/payments/${encodeURIComponent(id)}/proof/url`),
  officialPlayers: (tournamentId, params = {}) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/official-players?${new URLSearchParams(params)}`),
};

export const entryApi = {
  mine: (params = {}) => apiRequest(`/entries/mine?${new URLSearchParams({ limit: 50, ...params })}`),
  create: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/entries`, { method: 'POST', body }),
  respond: (id, action, token) => apiRequest(`/entries/${encodeURIComponent(id)}/partner`, { method: 'PATCH', body: { action, ...(token ? { token } : {}) } }),
  respondInvite: (id, action, token) => apiRequest(`/entries/${encodeURIComponent(id)}/invite`, { method: 'PATCH', body: { action, ...(token ? { token } : {}) } }),
  cancel: (id, body) => apiRequest(`/entries/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', body }),
  archive: id => apiRequest(`/entries/${encodeURIComponent(id)}/archive`, { method: 'PATCH', body: {} }),
  partnerSearch: q => apiRequest(`/players/partner-search?${new URLSearchParams({ q })}`),
  guestCheck: (tournamentId, body) => apiRequest(`/tournaments/${encodeURIComponent(tournamentId)}/guests/check`, { method: 'POST', body }),
  guestDocuments: entryId => apiRequest(`/entries/${encodeURIComponent(entryId)}/guests/documents`),
  uploadGuestDocument: (entryId, index, kind, file) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest(`/entries/${encodeURIComponent(entryId)}/guests/${encodeURIComponent(index)}/documents/${encodeURIComponent(kind)}`, { method: 'POST', body });
  },
  guestDocumentUrl: docId => apiRequest(`/guest-documents/${encodeURIComponent(docId)}/url`),
};

export const organizerGuestApi = {
  update: (entryId, index, body) => apiRequest(`/organizer/registrations/${encodeURIComponent(entryId)}/guests/${encodeURIComponent(index)}`, { method: 'PATCH', body }),
};

export const recoveryApi = {
  mine: () => apiRequest('/profile/recovery'),
  submit: body => {
    const form = new FormData();
    form.append('file', body.file);
    for (const [key, value] of Object.entries(body)) {
      if (key !== 'file' && value !== undefined) form.append(key, value);
    }
    return apiRequest('/profile/recovery', { method: 'POST', body: form });
  },
  idUrl: id => apiRequest(`/profile/recovery/${encodeURIComponent(id)}/id/url`),
  submitObjection: (requestId, token) => apiRequest(`/auth/recovery/objection/${encodeURIComponent(requestId)}?token=${encodeURIComponent(token)}`),
};

export const adminRecoveryApi = {
  queue: (params = {}) => apiRequest(`/admin/recovery-requests?${new URLSearchParams({ status: 'pending', ...params })}`),
  decide: (id, body) => apiRequest(`/admin/recovery-requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body }),
  idUrl: id => apiRequest(`/admin/recovery-requests/${encodeURIComponent(id)}/id/url`),
  oldDocUrl: (id, kind) => apiRequest(`/admin/recovery-requests/${encodeURIComponent(id)}/old-documents/${encodeURIComponent(kind)}/url`),
};

export const verificationApi = {
  status: () => apiRequest('/profile/verification'),
  submit: body => apiRequest('/profile/verification', { method: 'POST', body }),
  myChangeRequests: () => apiRequest('/profile/verification/change-requests'),
  submitChangeRequest: body => apiRequest('/profile/verification/change-requests', { method: 'POST', body }),
};

export const adminVerificationApi = {
  queue: (params = {}) => apiRequest(`/staff/verifications?${new URLSearchParams({ status: 'pending', ...params })}`),
  decide: (id, body) => apiRequest(`/staff/verifications/${encodeURIComponent(id)}/decision`, { method: 'POST', body }),
  documents: id => apiRequest(`/staff/verifications/${encodeURIComponent(id)}/documents`),
  documentUrl: (id, kind) => apiRequest(`/staff/verifications/${encodeURIComponent(id)}/documents/${encodeURIComponent(kind)}/url`),
  changeRequests: (params = {}) => apiRequest(`/staff/change-requests?${new URLSearchParams({ status: 'pending', ...params })}`),
  decideChange: (id, body) => apiRequest(`/staff/change-requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body }),
};

export function dashboardPath(user) {
  for (const [role, path] of [['superadmin', 'superadmin'], ['court_owner', 'court-owner'], ['staff', 'staff'], ['tournament_organizer', 'organizer'], ['player', 'player']]) {
    if (user?.roles.includes(role)) return `/${path}/dashboard`;
  }
  return '/auth/login';
}
