import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeConditions, describeDays, describeTrigger, requiredPermissions, summarize, validate } from './describe';
import { RECIPES } from './recipes';
import type { Rule } from './types';

const rule = (over: Partial<Rule>): Rule => ({ id: 'r', name: 'Test', enabled: true, createdAt: 0, trigger: { type: 'charging', state: 'connected' }, actions: [{ type: 'dnd', on: true }], ...over });

test('day sets read naturally', () => {
  assert.equal(describeDays([]), 'every day');
  assert.equal(describeDays([5, 1, 2, 3, 4]), 'weekdays');
  assert.equal(describeDays([7, 6]), 'weekends');
  assert.equal(describeDays([1, 3]), 'Mon, Wed');
});

test('triggers and conditions are described', () => {
  assert.equal(describeTrigger({ type: 'time', hour: 7, minute: 5, days: [6, 7] }), 'At 07:05, weekends');
  assert.equal(describeTrigger({ type: 'prayer', prayer: 'maghrib', offsetMinutes: -5 }), '5 min before Maghrib');
  assert.equal(describeTrigger({ type: 'wifi', state: 'disconnected', ssid: ' Home ' }), 'When leaving “Home”');
  assert.equal(describeConditions({ window: { start: 22 * 60, end: 6 * 60 } }), 'between 22:00 and 06:00');
  assert.equal(summarize(rule({})), 'When the charger is plugged in → Do Not Disturb on');
});

test('permissions follow from what the rule does', () => {
  assert.deepEqual(requiredPermissions(rule({})).sort(), ['batteryUnrestricted', 'doNotDisturb']);
  assert.deepEqual(
    requiredPermissions(rule({ trigger: { type: 'wifi', state: 'connected', ssid: 'Office' }, actions: [{ type: 'brightness', percent: 5 }] })).sort(),
    ['batteryUnrestricted', 'location', 'locationServices', 'writeSettings'],
  );
  // Leaving silent mode for "vibrate" is a Do Not Disturb change on Android too.
  assert.deepEqual(requiredPermissions(rule({ trigger: { type: 'time', hour: 1, minute: 0, days: [] }, actions: [{ type: 'ringer', mode: 'vibrate' }] })).sort(), ['doNotDisturb', 'exactAlarms']);
  assert.deepEqual(requiredPermissions(rule({ trigger: { type: 'unlock' }, actions: [{ type: 'autoRotate', on: false }, { type: 'vibrate', pattern: 'pulse' }] })).sort(), ['batteryUnrestricted', 'writeSettings']);
});

test('validation catches empty and inconsistent rules', () => {
  assert.deepEqual(validate(rule({})), []);
  const errors = validate(rule({ name: ' ', actions: [], conditions: { window: { start: 60, end: 60 } } })).map((e) => e.field);
  assert.deepEqual(errors.sort(), ['actions', 'conditions', 'name']);
  assert.equal(validate(rule({ actions: [{ type: 'notify', title: '', body: '' }] }))[0].field, 'actions');
});

test('every recipe is a valid rule apart from Wi-Fi names the user fills in', () => {
  for (const recipe of RECIPES) {
    assert.deepEqual(validate({ ...recipe.rule, id: recipe.id, enabled: true, createdAt: 0 }), [], recipe.id);
  }
});

test('battery saver trigger and speak action describe and validate', () => {
  const r = rule({ trigger: { type: 'powerSave', state: 'on' }, actions: [{ type: 'speak', text: 'Saving power' }] });
  assert.equal(describeTrigger(r.trigger), 'When battery saver turns on');
  assert.match(summarize(r), /Say “Saving power”/);
  assert.deepEqual(requiredPermissions(r), ['batteryUnrestricted']);
  assert.equal(validate(rule({ actions: [{ type: 'speak', text: '  ' }] }))[0].field, 'actions');
});

import { canRestore, duration } from './describe';
import { upcomingPrayerTimes } from './prayer';
import { readBackup, makeBackup } from './transfer';

const base = { id: 'r1', name: 'Maghrib', enabled: true, createdAt: 1 };

test('any battery level from 1 to 100 is accepted', () => {
  for (const level of [1, 7, 83, 99, 100]) {
    assert.deepEqual(validate({ ...base, trigger: { type: 'battery', direction: 'below', level }, actions: [{ type: 'dnd', on: true }] }), [], `level ${level}`);
  }
  assert.ok(validate({ ...base, trigger: { type: 'battery', direction: 'below', level: 0 }, actions: [{ type: 'dnd', on: true }] }).length > 0);
  assert.ok(validate({ ...base, trigger: { type: 'battery', direction: 'below', level: 82.5 }, actions: [{ type: 'dnd', on: true }] }).length > 0);
  assert.equal(describeTrigger({ type: 'battery', direction: 'below', level: 83 }), 'When battery drops below 83%');
});

test('prayer offsets and put-back windows read naturally', () => {
  const rule = { ...base, trigger: { type: 'prayer' as const, prayer: 'maghrib' as const, offsetMinutes: -5 }, actions: [{ type: 'ringer' as const, mode: 'silent' as const }], restoreAfterMinutes: 30 };
  assert.equal(summarize(rule), '5 min before Maghrib → Silent for 30 min, then back to how it was');
  assert.equal(describeTrigger({ type: 'prayer', prayer: 'all', offsetMinutes: 0 }), 'At every prayer');
  assert.equal(describeTrigger({ type: 'prayer', prayer: 'isha', offsetMinutes: 90 }), '1 h 30 min after Isha');
  assert.equal(duration(60), '1 h');
  assert.equal(duration(45), '45 min');
  assert.deepEqual(validate(rule), []);
});

test('put back needs an action that can be undone and a sensible time', () => {
  const notifyOnly = { ...base, trigger: { type: 'unlock' as const }, actions: [{ type: 'notify' as const, title: 'Hi', body: '' }], restoreAfterMinutes: 10 };
  assert.equal(canRestore(notifyOnly.actions), false);
  assert.match(validate(notifyOnly)[0].message, /works with ringer/);
  const tooLong = { ...base, trigger: { type: 'unlock' as const }, actions: [{ type: 'dnd' as const, on: true }], restoreAfterMinutes: 13 * 60 };
  assert.match(validate(tooLong)[0].message, /1 minute to 12 hours/);
  assert.equal(summarize({ ...notifyOnly, restoreAfterMinutes: undefined }).includes('back to how it was'), false);
});

test('every prayer means the five daily prayers, merged in time order', () => {
  const lahore = { lat: 31.5204, lng: 74.3587 };
  const from = new Date(2026, 11, 7, 0, 0);
  const all = upcomingPrayerTimes('all', -5, lahore, 'karachi', 'hanafi', from, 2);
  assert.equal(all.length, 10, 'five a day, sunrise excluded');
  assert.deepEqual([...all].sort((a, b) => a - b), all);
  const maghrib = upcomingPrayerTimes('maghrib', -5, lahore, 'karachi', 'hanafi', from, 2);
  for (const t of maghrib) assert.ok(all.includes(t));
});

test('the put-back time survives a backup and restore', () => {
  const rule = { ...base, trigger: { type: 'prayer' as const, prayer: 'all' as const, offsetMinutes: -5 }, actions: [{ type: 'ringer' as const, mode: 'silent' as const }], restoreAfterMinutes: 30 };
  const back = readBackup(makeBackup([rule], { location: { name: 'Lahore', lat: 31.5, lng: 74.3 }, method: 'karachi', school: 'hanafi' }, '1.7.0'));
  assert.equal(back.rules[0].restoreAfterMinutes, 30);
  assert.equal(back.rules[0].trigger.type === 'prayer' && back.rules[0].trigger.prayer, 'all');
});
