import { randomBytes } from 'node:crypto';
import { decryptIntegrationSecret, encryptIntegrationSecret } from '../security/integration-secrets.js';
import { fail } from '../utils/http.js';
import { googleConfigured, googleSettings } from './integrations.js';

const PROVIDER = 'google_drive';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ROOT_FOLDER = 'shuddle-arena reports';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';

/** Folder name for a day, M-D-YY with no zero padding (for example 11-9-26). */
export function reportDateName(date = new Date()) {
  return `${date.getMonth() + 1}-${date.getDate()}-${String(date.getFullYear()).slice(-2)}`;
}

export function reportFilename(name) {
  const base = String(name).replace(/\.pdf$/i, '').replace(/[^a-z0-9._-]+/gi, '-').replace(/^[.-]+|[.-]+$/g, '');
  return `${base || 'report'}.pdf`;
}

export function multipartBody(metadata, content) {
  const boundary = `shuddle-${randomBytes(12).toString('hex')}`;
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`;
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body: Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--`)]),
  };
}

export async function driveCredentials(models, config) {
  const { credentials } = await googleSettings(models, config);
  if (!googleConfigured(credentials)) fail(409, 'NOT_CONFIGURED', 'Google OAuth is not configured');
  return credentials;
}

export function authorizationUrl({ clientId }, redirectUri, state) {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state,
  }).toString();
  return url.toString();
}

async function tokenRequest(params) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || 'Token request failed');
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function driveRequest(accessToken, url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, ...options.headers },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    // Google's reason (no token or file content) so a failed save can be diagnosed from the API log.
    const reason = await response.json().then(body => body.error?.message, () => '');
    console.error('Drive request failed:', response.status, reason);
    fail(502, 'DRIVE_UNAVAILABLE', 'Google Drive rejected the request');
  }
  return response.json();
}

async function ensureFolder(accessToken, name, parentId = 'root') {
  const q = `name='${name}' and mimeType='${FOLDER_MIME}' and '${parentId}' in parents and trashed=false`;
  const found = await driveRequest(accessToken, `${FILES_URL}?${new URLSearchParams({ q, fields: 'files(id,webViewLink)', pageSize: '1' })}`);
  if (found.files?.[0]) return found.files[0];
  return driveRequest(accessToken, `${FILES_URL}?fields=id,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
  });
}

// Serialize per user so two same-day uploads cannot create duplicate date folders (single API process only).
const queues = new Map();
function serialized(key, task) {
  const run = (queues.get(key) ?? Promise.resolve()).then(task);
  const settled = run.catch(() => {});
  queues.set(key, settled);
  settled.then(() => { if (queues.get(key) === settled) queues.delete(key); });
  return run;
}

export async function connectDrive(models, config, userId, code, redirectUri) {
  const credentials = await driveCredentials(models, config);
  const tokens = await tokenRequest({
    code, client_id: credentials.clientId, client_secret: credentials.clientSecret,
    redirect_uri: redirectUri, grant_type: 'authorization_code',
  });
  if (!tokens.refresh_token) fail(502, 'DRIVE_UNAVAILABLE', 'Google did not return Drive access');
  // Create the reports folder up front so "Open Drive folder" works before the first report is saved.
  let folderUrl;
  try {
    folderUrl = (await ensureFolder(tokens.access_token, ROOT_FOLDER)).webViewLink;
  } catch {
    // Non-fatal: the folder is created (and its link stored) on the first saved report instead.
  }
  await models.drive_connections.findOneAndUpdate({ userId }, {
    $set: {
      refreshTokenEncrypted: encryptIntegrationSecret(tokens.refresh_token, config, PROVIDER, 'refreshToken'),
      connectedAt: new Date(),
      ...(folderUrl && { folderUrl }),
    },
  }, { upsert: true });
}

export async function disconnectDrive(models, userId) {
  await models.drive_connections.deleteOne({ userId });
}

export async function saveReportPdf(models, config, userId, filename, pdf) {
  const connection = await models.drive_connections.findOne({ userId }).lean();
  if (!connection) fail(409, 'DRIVE_NOT_CONNECTED', 'Connect Google Drive to save reports');
  const credentials = await driveCredentials(models, config);
  const refreshToken = decryptIntegrationSecret(connection.refreshTokenEncrypted, config, PROVIDER, 'refreshToken');

  return serialized(String(userId), async () => {
    let accessToken;
    try {
      ({ access_token: accessToken } = await tokenRequest({
        refresh_token: refreshToken, client_id: credentials.clientId,
        client_secret: credentials.clientSecret, grant_type: 'refresh_token',
      }));
    } catch (error) {
      if (error.status === 400 || error.status === 401) {
        console.error('Drive token refresh rejected; disconnecting user:', error.status, error.message);
        await disconnectDrive(models, userId);
        fail(409, 'DRIVE_NOT_CONNECTED', 'Google Drive access expired. Connect Google Drive again.');
      }
      throw error;
    }
    const root = await ensureFolder(accessToken, ROOT_FOLDER);
    if (root.webViewLink && root.webViewLink !== connection.folderUrl) {
      await models.drive_connections.updateOne({ userId }, { $set: { folderUrl: root.webViewLink } });
    }
    const day = await ensureFolder(accessToken, reportDateName(), root.id);
    const { contentType, body } = multipartBody({ name: filename, parents: [day.id] }, pdf);
    const file = await driveRequest(accessToken, `${UPLOAD_URL}?uploadType=multipart&fields=id,webViewLink`, {
      method: 'POST', headers: { 'Content-Type': contentType }, body,
    });
    return { folderUrl: day.webViewLink, fileUrl: file.webViewLink };
  });
}
