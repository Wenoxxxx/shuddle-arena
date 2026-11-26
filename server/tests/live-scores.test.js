import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { manilaDayKey } from '../src/services/manila-time.js';

let replica, connection, models, app, hash, baseUrl, server;
const config = {
  SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10,
  GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
  SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4),
};

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_live_scores'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
  await new Promise(resolve => { server = app.listen(0, resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});
afterEach(async () => {
  await new Promise(resolve => server?.close(resolve));
  await new Promise(resolve => setTimeout(resolve, 50));
});

async function login(email, password = 'test-password-123') {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  return res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
}

async function account(roles = ['player']) {
  const email = `${new mongoose.Types.ObjectId()}@example.com`;
  const user = await models.users.create({ email, passwordHash: hash, profile: { firstName: 'Test', lastName: 'User' }, roles, status: 'active' });
  const cookie = await login(email);
  return { user, cookie };
}

async function seedLiveMatch() {
  const now = new Date();
  const manager = await account(['player', 'tournament_organizer']);
  const umpire = await account(['player']);
  const playerA = await account(['player']);
  const playerB = await account(['player']);
  const tournament = await models.tournaments.create({
    organizerId: manager.user._id, name: 'Live Cup', status: 'open',
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + 86400000),
    schedulePublishedAt: new Date(now.getTime() - 60000),
    scoringSettings: {
      pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, roundOverrides: [],
      umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 30 },
      walkoverPointCredit: null,
    },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager.user._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const entryA = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [playerA.user._id],
    registeredBy: playerA.user._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-LIVE-A',
  });
  const entryB = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [playerB.user._id],
    registeredBy: playerB.user._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-LIVE-B',
  });
  const court = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'Court 1', status: 'active',
    windows: [{ startAt: new Date(now.getTime() - 3600000), endAt: new Date(now.getTime() + 3600000) }],
  });
  const assignment = await models.umpire_assignments.create({
    tournamentId: tournament._id, tournamentCourtId: court._id, day: manilaDayKey(now),
    playerId: umpire.user._id, invitedBy: manager.user._id, status: 'active', unlockedAt: now,
    scoreRevision: 0,
    codeHash: 'test', codeSalt: 'test', wrongAttempts: 0, codeExpiresAt: new Date(now.getTime() + 86400000),
  });
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
    round: 'Semifinal 1', matchNumber: 'SF1', entryA: entryA._id, entryB: entryB._id,
    registrationIds: [entryA._id, entryB._id], status: 'scheduled', courtId: court._id,
    designatedUmpireAssignmentId: assignment._id,
    scheduledAt: new Date(now.getTime() - 30000), scheduledEndAt: new Date(now.getTime() + 1800000),
  });
  return { manager, umpire, playerA, playerB, tournament, category, entryA, entryB, court, assignment, match };
}

async function umpireCall(cookie, method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method, headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  assert.equal(res.status, 200, `${method} ${path}: ${JSON.stringify(payload).slice(0, 300)}`);
  return payload.data;
}

function streamReader(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const takeEvents = () => {
    const found = [];
    let index;
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      const chunk = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const dataLine = chunk.split('\n').find(line => line.startsWith('data:'));
      if (chunk.startsWith('event: score') && dataLine) {
        found.push(JSON.parse(dataLine.slice('data:'.length).trim()));
      }
    }
    return found;
  };
  return {
    async next(timeoutMs = 15000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const found = takeEvents();
        if (found.length) return found[0];
        if (Date.now() >= deadline) return null;
        const { done, value } = await reader.read();
        if (done) return null;
        buffer += decoder.decode(value, { stream: true });
      }
    },
    cancel() { return reader.cancel().catch(() => {}); },
  };
}

describe('live score push', () => {
  it('requires sign-in for the stream', async () => {
    const res = await fetch(`${baseUrl}/live/stream?match=6b07be52679613a3e1ef6a71`);
    assert.equal(res.status, 401);
    await res.body?.cancel().catch(() => {});
  });

  it('pushes the fresh snapshot when the umpire scores, with no polling', async () => {
    const f = await seedLiveMatch();
    const res = await fetch(`${baseUrl}/live/stream?match=${f.match._id}`, {
      headers: { Accept: 'text/event-stream', Cookie: f.playerA.cookie },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const stream = streamReader(res);
    try {
      const hello = await stream.next();
      assert.ok(hello, 'server sends a hello snapshot on open');
      assert.equal(String(hello.id), String(f.match._id));
      await umpireCall(f.umpire.cookie, 'POST', `/umpire/matches/${f.match._id}/start`, {
        assignmentId: String(f.assignment._id), expectedSequence: 0,
      });
      await umpireCall(f.umpire.cookie, 'POST', `/umpire/matches/${f.match._id}/coin-toss`, {
        assignmentId: String(f.assignment._id), expectedSequence: 1,
        serverSide: 'A', serverPlayerId: String(f.playerA.user._id),
        receiverPlayerId: String(f.playerB.user._id), endA: 'near',
      });
      await umpireCall(f.umpire.cookie, 'POST', `/umpire/matches/${f.match._id}/point`, {
        assignmentId: String(f.assignment._id), expectedSequence: 2, side: 'A',
      });
      const startEvent = await stream.next();
      assert.ok(startEvent, 'start pushes a snapshot');
      const pointEvent = await stream.next();
      assert.ok(pointEvent, 'the point pushes a snapshot without polling');
      assert.deepEqual(pointEvent.score, [{ a: 1, b: 0 }]);
      assert.deepEqual(pointEvent.gamesWon, { A: 0, B: 0 });
    } finally {
      stream.cancel();
      await res.body?.cancel().catch(() => {});
    }
  });

  it('includes the default timer and absent player in the pushed snapshot', async () => {
    const f = await seedLiveMatch();
    const res = await fetch(`${baseUrl}/live/stream?match=${f.match._id}`, {
      headers: { Accept: 'text/event-stream', Cookie: f.playerA.cookie },
    });
    assert.equal(res.status, 200);
    const stream = streamReader(res);
    try {
      assert.ok(await stream.next(), 'server sends a hello snapshot on open');
      await umpireCall(f.umpire.cookie, 'POST', `/umpire/matches/${f.match._id}/default-timer`, {
        assignmentId: String(f.assignment._id), expectedSequence: 0, absentSide: 'B',
      });
      const timerEvent = await stream.next();
      assert.ok(timerEvent, 'the default timer pushes a snapshot');
      assert.ok(timerEvent.defaultDueAt, 'snapshot carries the timer deadline');
      assert.equal(timerEvent.defaultAbsentSide, 'B');
      assert.ok(JSON.stringify(timerEvent.absent).includes('User'), 'snapshot names the absent player');
      assert.match(timerEvent.status, /scheduled|live/);
    } finally {
      stream.cancel();
      await res.body?.cancel().catch(() => {});
    }
  });

  it('rejects unpublished matches and filters other tournaments out', async () => {
    const f = await seedLiveMatch();
    await models.tournaments.updateOne({ _id: f.tournament._id }, { $unset: { schedulePublishedAt: 1 } });
    const hidden = await fetch(`${baseUrl}/live/stream?match=${f.match._id}`, {
      headers: { Accept: 'text/event-stream', Cookie: f.playerA.cookie },
    });
    assert.equal(hidden.status, 404);
    await hidden.body?.cancel().catch(() => {});
    const wrong = await fetch(`${baseUrl}/live/stream?tournament=6b07be52679613a3e1ef6a71`, {
      headers: { Accept: 'text/event-stream', Cookie: f.playerA.cookie },
    });
    assert.equal(wrong.status, 404);
    await wrong.body?.cancel().catch(() => {});
  });
});
