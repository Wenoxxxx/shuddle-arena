import assert from 'node:assert/strict';
import { it } from 'node:test';
import { comparePlayerNames, playerName, rosterName } from '../../shared/player-name.mjs';

it('formats compound surnames, initials and suffixes without changing the sort order', () => {
  const profile = { firstName: 'Juan', lastName: 'de la Cruz', middleInitial: 'm.', suffix: 'Jr.' };
  assert.equal(playerName(profile), 'Juan de la Cruz Jr.');
  assert.equal(rosterName(profile), 'de la Cruz, Juan M. Jr.');
  assert.equal(rosterName({ firstName: 'Juan', lastName: 'Santos' }), 'Santos, Juan');
  assert.equal(comparePlayerNames(profile, { ...profile, suffix: 'Sr.' }), 0);
  assert.ok(comparePlayerNames(profile, { firstName: 'Ana', lastName: 'Santos' }) < 0);
});
