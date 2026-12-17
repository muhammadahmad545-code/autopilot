import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECIPES } from './recipes';
import { exportRules, importRules } from './transfer';
import type { Rule } from './types';

let n = 0;
const id = () => `id-${++n}`;
const rule: Rule = { id: 'a', name: 'Bedtime', enabled: true, createdAt: 1, trigger: { type: 'time', hour: 23, minute: 0, days: [] }, actions: [{ type: 'dnd', on: true }] };

test('round-trips rules with new ids, disabled for review', () => {
  const { rules, skipped } = importRules(exportRules([rule]), id);
  assert.equal(skipped, 0);
  assert.equal(rules[0].name, 'Bedtime');
  assert.notEqual(rules[0].id, 'a');
  assert.equal(rules[0].enabled, false);
});

test('rejects foreign text and skips malformed rules', () => {
  assert.throws(() => importRules('hello', id), /not Autopilot/);
  assert.throws(() => importRules('{"rules": []}', id), /not Autopilot/);
  const mixed = JSON.stringify({ app: 'basalt-autopilot', version: 1, rules: [rule, { name: 'x', trigger: { type: 'nuke' }, actions: [{ type: 'dnd', on: true }] }, { ...rule, actions: [{ type: 'rm -rf' }] }] });
  const { rules, skipped } = importRules(mixed, id);
  assert.equal(rules.length, 1);
  assert.equal(skipped, 2);
});

import { backupFileName, makeBackup, mergeRules, readBackup } from './transfer';

const settings = { location: { name: 'Lahore', lat: 31.52, lng: 74.36 }, method: 'karachi' as const, school: 'hanafi' as const };
const off: Rule = { ...rule, id: 'b', name: 'Quiet mornings', enabled: false };

test('a backup file keeps every rule, its on/off state and the prayer settings', () => {
  const back = readBackup(makeBackup([rule, off], settings, '1.5.0', 1_800_000_000_000));
  assert.equal(back.skipped, 0);
  assert.deepEqual(back.rules.map((r) => [r.id, r.enabled]), [['a', true], ['b', false]]);
  assert.deepEqual(back.settings, settings);
  assert.equal(back.exportedAt, 1_800_000_000_000);
});

test('other files are refused and bad parts of a backup are dropped', () => {
  assert.throws(() => readBackup('nope'), /not an Autopilot backup/);
  assert.throws(() => readBackup(exportRules([rule])), /not an Autopilot backup/);
  assert.throws(() => readBackup(JSON.stringify({ format: 'autopilot-backup', version: 9 })), /newer Autopilot/);
  const messy = JSON.stringify({
    format: 'autopilot-backup',
    version: 1,
    rules: [rule, rule, { ...rule, id: '../x' }, { ...rule, id: 'c', trigger: { type: 'nuke' } }],
    settings: { location: { lat: 999, lng: 0 }, method: 'flat-earth', school: 'hanafi' },
  });
  const back = readBackup(messy);
  assert.deepEqual(back.rules.map((r) => r.id), ['a']);
  assert.equal(back.skipped, 3);
  assert.deepEqual(back.settings, { school: 'hanafi' });
});

test('restoring twice adds nothing, and rules already here are kept as they are', () => {
  const edited = { ...rule, name: 'Bedtime (edited)' };
  const first = mergeRules([], [rule, off]);
  assert.equal(first.added, 2);
  const second = mergeRules([edited, off], [rule, off]);
  assert.equal(second.added, 0);
  assert.equal(second.rules[0].name, 'Bedtime (edited)');
});

test('backup file names carry the local date', () => {
  assert.equal(backupFileName(new Date(2026, 10, 30)), 'autopilot-backup-2026-11-30.json');
});

test('a damaged rule is skipped instead of breaking the screens that show it', () => {
  const bad = [
    { ...rule, trigger: { type: 'wifi', state: 'sideways' } },
    { ...rule, trigger: { type: 'time', days: [] } },
    { ...rule, trigger: { type: 'time', hour: 9, minute: 0, days: 'Monday' } },
    { ...rule, trigger: { type: 'prayer', prayer: 'brunch', offsetMinutes: 0 } },
    { ...rule, actions: [{ type: 'notify' }] },
    { ...rule, actions: [{ type: 'brightness', percent: 'max' }] },
    { ...rule, conditions: { days: 5 } },
    { ...rule, conditions: { window: { start: 'noon', end: 60 } } },
    null,
  ];
  const { rules, skipped } = importRules(JSON.stringify({ app: 'basalt-autopilot', version: 1, rules: [...bad, rule] }), id);
  assert.equal(skipped, bad.length);
  assert.equal(rules.length, 1);
});

test('every recipe survives being shared and imported unchanged', () => {
  const all = RECIPES.map((r, i) => ({ ...r.rule, id: `r${i}`, enabled: true, createdAt: 1 }));
  const { rules, skipped } = importRules(exportRules(all), id);
  assert.equal(skipped, 0);
  rules.forEach((r, i) => {
    assert.deepEqual(r.trigger, all[i].trigger);
    assert.deepEqual(r.actions, all[i].actions);
    assert.deepEqual(r.conditions, all[i].conditions);
  });
});
