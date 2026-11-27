import { describe, expect, it } from 'vitest';
import { profileChanges } from './profile-changes';

const saved = {
  firstName: 'Ana', lastName: 'Cruz', middleInitial: 'B', suffix: '', birthdate: '2000-01-02', sex: 'female',
  phone: '0917', team: 'Smash', regionCode: 'r', provinceCode: 'p', cityCode: 'c', barangayCode: 'b',
};

describe('profileChanges', () => {
  it('is empty when nothing changed', () => {
    expect(profileChanges(saved, { ...saved })).toEqual({});
  });

  it('sends only edited fields, never the locked birthdate', () => {
    expect(profileChanges(saved, { ...saved, phone: '0918', team: '' })).toEqual({ phone: '0918', team: '' });
  });

  it('sends a first birthdate and sex but never blanks them', () => {
    const fresh = { ...saved, birthdate: '', sex: '' };
    expect(profileChanges(fresh, { ...fresh, birthdate: '2001-03-04', sex: 'male' })).toEqual({ birthdate: '2001-03-04', sex: 'male' });
    expect(profileChanges(saved, { ...saved, sex: '' })).toEqual({});
  });

  it('sends the whole address when any level changed and all are filled', () => {
    expect(profileChanges(saved, { ...saved, barangayCode: 'b2' })).toEqual({
      address: { regionCode: 'r', provinceCode: 'p', cityCode: 'c', barangayCode: 'b2' },
    });
    expect(profileChanges(saved, { ...saved, cityCode: 'c2', barangayCode: '' })).toEqual({});
  });
});
