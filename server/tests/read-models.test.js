import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { derivePaymentStatus, deriveRefundStatus, durationMinutes } from '../src/services/read-models.js';
import { entryLabel, slotLabel } from '../src/services/match-labels.js';
import { applyProjection, filterFields, projectionNeeds, same, splitFilter } from '../src/data/core.js';

describe('derived statuses', () => {
  it('derives booking and entry payment status from payments and refunds', () => {
    assert.equal(derivePaymentStatus([], []), 'unpaid');
    assert.equal(derivePaymentStatus([{ status: 'pending', amount: 450 }], []), 'pending');
    assert.equal(derivePaymentStatus([{ status: 'paid', amount: 450 }], []), 'paid');
    assert.equal(derivePaymentStatus([{ status: 'paid', amount: 450 }], [{ status: 'processed', amount: 200 }]), 'partially_refunded');
    assert.equal(derivePaymentStatus([{ status: 'refunded', amount: 450 }], [{ status: 'processed', amount: 450 }]), 'refunded');
    assert.equal(derivePaymentStatus([{ status: 'paid', amount: 500 }], [{ status: 'refunded', refundedAmount: 100 }], { entry: true }), 'refunded', 'entries have no partial state');
    assert.equal(derivePaymentStatus([{ status: 'failed', amount: 500 }], []), 'unpaid');
  });

  it('maps the latest refund to the entry refund status', () => {
    assert.equal(deriveRefundStatus([]), null);
    assert.equal(deriveRefundStatus([{ status: 'pending', createdAt: new Date(1) }]), 'refund_pending');
    assert.equal(deriveRefundStatus([{ status: 'pending', createdAt: new Date(1) }, { status: 'refunded', createdAt: new Date(2) }]), 'refunded');
    assert.equal(deriveRefundStatus([{ status: 'denied', createdAt: new Date(3) }, { status: 'refunded', createdAt: new Date(2) }]), 'refund_denied');
  });

  it('derives booking length in minutes', () => {
    assert.equal(durationMinutes({ startAt: new Date('2026-01-01T10:00:00Z'), endAt: new Date('2026-01-01T12:00:00Z') }), 120);
  });
});

describe('match labels', () => {
  it('labels known entries with names and team, and unknown slots with their placeholder', () => {
    assert.equal(entryLabel({ name: 'Ana Cruz', team: 'Smash Club' }), 'Ana Cruz · Smash Club');
    assert.equal(entryLabel({ name: 'Ana Cruz', team: 'None' }), 'Ana Cruz');
    assert.equal(entryLabel(null), 'TBD');
    const entries = new Map([['e1', { name: 'Ben', team: 'None' }]]);
    assert.equal(slotLabel('e1', null, entries), 'Ben');
    assert.equal(slotLabel(null, 'Winner of G3', entries), 'Winner of G3');
    assert.equal(slotLabel(null, null, entries), 'TBD');
  });
});

describe('data layer helpers', () => {
  it('pushes only root fields ahead of the lookups', () => {
    const root = path => ['_id', 'status', 'email'].includes(path.split('.')[0]);
    assert.deepEqual(splitFilter({ status: 'active', 'profile.team': 'X' }, root), { pushed: { status: 'active' }, residual: true });
    assert.deepEqual(splitFilter({ $and: [{ email: 'a' }, { roles: 'staff' }] }, root), { pushed: { $and: [{ email: 'a' }] }, residual: true });
    assert.deepEqual(splitFilter({ $or: [{ email: 'a' }, { status: 'x' }] }, root), { pushed: { $or: [{ email: 'a' }, { status: 'x' }] }, residual: false });
  });

  it('reads the fields a filter and a projection need', () => {
    assert.deepEqual([...filterFields({ 'profile.team': 1, $or: [{ roles: 'x' }, { $expr: { $eq: ['$status', 'a'] } }] })].sort(), ['profile', 'roles', 'status']);
    assert.deepEqual([...projectionNeeds({ 'profile.firstName': 1, roles: 1 })].sort(), ['profile', 'roles']);
    assert.equal(projectionNeeds({ passwordHash: 0 }), null);
  });

  it('projects rebuilt documents in memory and compares BSON values', () => {
    const doc = { _id: 1, a: { b: 2, c: 3 }, d: 4 };
    assert.deepEqual(applyProjection(doc, { 'a.b': 1 }), { _id: 1, a: { b: 2 } });
    assert.deepEqual(applyProjection(doc, { d: 0, 'a.c': 0 }), { _id: 1, a: { b: 2 } });
    assert.equal(same({ x: new Date(5), y: undefined }, { x: new Date(5) }), true);
    assert.equal(same([1, 2], [2, 1]), false);
  });
});
