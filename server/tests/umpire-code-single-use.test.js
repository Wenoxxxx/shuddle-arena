import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createUmpiresService } from '../src/services/umpires.js';
import { manilaDayKey } from '../src/services/manila-time.js';
import { devOutbox } from '../src/services/tournament-mail.js';

let replica, connection, models;
const DAY = 86400000;

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_umpire_single_use'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

describe('one-time umpire codes', () => {
  it('burns the code on first unlock but keeps the session working', async () => {
    const now = new Date('2030-05-25T02:00:00.000Z');
    const day = manilaDayKey(now);
    const service = createUmpiresService(models, connection, { now: () => now, config: { NODE_ENV: 'test' } });
    const manager = await models.users.create({
      email: `mgr-${new mongoose.Types.ObjectId()}@example.com`, passwordHash: 'x',
      profile: { firstName: 'Flow', lastName: 'Manager' }, roles: ['player', 'tournament_organizer'], status: 'active',
    });
    const umpire = await models.users.create({
      email: `ump-${new mongoose.Types.ObjectId()}@example.com`, passwordHash: 'x',
      profile: { firstName: 'Court', lastName: 'Umpire' }, roles: ['player'], status: 'active',
    });
    const tournament = await models.tournaments.create({
      organizerId: manager._id, name: `Single-use ${new mongoose.Types.ObjectId()}`, status: 'ongoing',
      startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
    });
    await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' });
    const court = await models.tournament_courts.create({
      tournamentId: tournament._id, name: 'Court 1', status: 'active',
      windows: [{ startAt: new Date(now.getTime() - 3600000), endAt: new Date(now.getTime() + 3600000) }],
    });
    const invited = await service.invite(manager, tournament._id, {
      tournamentCourtId: court._id, playerId: umpire._id, day,
    });
    const mail = devOutbox.find(item => item.to === umpire.email);
    assert.equal(mail?.subject, `Umpire code · ${tournament.name}`);
    assert.ok(mail.textContent.includes(`Umpire code: ${invited.code}`));
    assert.match(mail.textContent, /Sign in to ShuddleArena to proceed\. Open Umpire/);
    assert.doesNotMatch(mail.textContent, /https?:\/\/|\/player\//);
    await service.accept(umpire, invited.assignment.id);
    const name = 'Court Umpire';
    await service.unlock(umpire, { assignmentId: invited.assignment.id, name, code: invited.code });
    await assert.rejects(
      service.unlock(umpire, { assignmentId: invited.assignment.id, name, code: invited.code }),
      error => error.code === 'INVALID_UMPIRE_CODE',
    );
    const dashboard = await service.dashboard(umpire, invited.assignment.id);
    assert.ok(dashboard.matches);
  });
});
