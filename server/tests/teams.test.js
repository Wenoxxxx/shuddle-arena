import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { normalizeTeamKey, resolveTeam } from '../src/services/teams.js';
import { distributeGroups } from '../src/services/bracket.js';

const run = promisify(execFile);
let replicaUri;
let replica;

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  replicaUri = replica.getUri('shuddle_teams');
}, { timeout: 180000 });
after(async () => {
  await replica?.stop();
});

async function script(name, args = []) {
  const { stdout } = await run('node', [`scripts/${name}`, ...args], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, MONGODB_URI: replicaUri },
  });
  const json = stdout.slice(0, stdout.lastIndexOf('}') + 1);
  return JSON.parse(json);
}

describe('team keys', () => {
  it('normalizes case, accents, punctuation and spacing; "None" is never a team', () => {
    assert.equal(normalizeTeamKey('Smash Club'), 'smash club');
    assert.equal(normalizeTeamKey('  SMASH--Club!! '), 'smash club');
    assert.equal(normalizeTeamKey('Smäsh Clüb'), 'smash club');
    assert.equal(normalizeTeamKey('None'), null);
    assert.equal(normalizeTeamKey(' none '), null);
    assert.equal(normalizeTeamKey(''), null);
    assert.equal(normalizeTeamKey(null), null);
  });

  it('separates brackets by key, never raw text', () => {
    const entries = [
      { id: 'a', seed: 1, team: 'Smash Club' },
      { id: 'b', seed: 2, team: 'smash  club!!' },
      { id: 'c', team: 'Other Team' },
      { id: 'd', team: 'None' },
    ];
    const groups = distributeGroups(entries, 2);
    // Same-key entries land in different groups; "None" entries may share one.
    const keyOf = id => groups.findIndex(group => group.some(entry => entry.id === id));
    assert.notEqual(keyOf('a'), keyOf('b'));
  });
});

describe('team spelling reuse and audit scripts', () => {
  let connection;
  let models;

  before(async () => {
    connection = await mongoose.createConnection(replicaUri, { autoIndex: false }).asPromise();
    models = createModels(connection);
    await setupDatabase(connection);
  });

  beforeEach(async () => {
    for (const model of Object.values(models)) await model.deleteMany({});
  });

  after(async () => {
    await connection?.close();
  });

  it('reuses the stored spelling when the key already exists', async () => {
    await models.users.create({
      email: 'keep@example.com', passwordHash: 'x', roles: ['player'], status: 'active',
      profile: { firstName: 'A', lastName: 'B', team: 'Smash Club', teamKey: 'smash club' },
    });
    const resolved = await resolveTeam(models, 'SMASH  club!!');
    assert.equal(resolved.team, 'Smash Club');
    assert.equal(resolved.teamKey, 'smash club');
    const fresh = await resolveTeam(models, 'Brand New Team');
    assert.equal(fresh.team, 'Brand New Team');
    assert.equal(fresh.teamKey, 'brand new team');
  });

  it('audits duplicate spellings and merges with a dry run first', async () => {
    await models.users.create({
      email: 'u1@example.com', passwordHash: 'x', roles: ['player'], status: 'active',
      profile: { firstName: 'A', lastName: 'B', team: 'Smash Club', teamKey: 'smash club' },
    });
    await models.users.create({
      email: 'u2@example.com', passwordHash: 'x', roles: ['player'], status: 'active',
      profile: { firstName: 'C', lastName: 'D', team: 'smash  club!!', teamKey: 'smash club' },
    });
    // One teams row per key: the second spelling reuses the first, so no duplicate exists to merge.
    const audit = await script('teams-duplicates.js');
    assert.equal(audit.duplicateKeys, 0);
    assert.deepEqual(audit.teams.map(row => [row.team, row.profiles]), [['Smash Club', 2]]);
    assert.equal(await models.users.countDocuments({ 'profile.team': 'Smash Club' }), 2);

    const dry = await script('teams-merge.js', ['--keep', 'SMASH Club', '--remove', 'Smash Club']);
    assert.equal(dry.mode, 'dry-run');
    assert.equal(dry.profileMatches, 2);
    assert.equal(await models.users.countDocuments({ 'profile.team': 'Smash Club' }), 2, 'a dry run changes nothing');

    const applied = await script('teams-merge.js', ['--keep', 'SMASH Club', '--remove', 'Smash Club', '--confirm']);
    assert.equal(applied.merged, true);
    assert.equal(await models.users.countDocuments({ 'profile.team': 'SMASH Club' }), 2, 'every profile shows the kept spelling');
    const auditRow = await connection.db.collection('admin_audit').findOne({ action: 'team_merged' });
    assert.ok(auditRow.reason.includes('2 profiles'));
  });
});
