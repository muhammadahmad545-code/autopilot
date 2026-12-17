import { PRAYERS } from './prayer';
import type { AsrSchool, CalcMethod, Location } from './prayer';
import type { Action, Conditions, PrayerName, Rule, Trigger } from './types';
import { validate } from './describe';

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T => allowed.includes(value as T);
const whole = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Weekdays 1-7, or null when the list is not one. Missing means every day. */
function cleanDays(raw: unknown): number[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || !raw.every((d) => whole(d, 1, 7))) return null;
  return [...new Set(raw as number[])].sort();
}

/** Every field a screen or the engine reads is checked, so a damaged file can never break the app. */
function cleanTrigger(raw: unknown): Trigger | null {
  const t = (raw ?? {}) as Record<string, unknown>;
  switch (t.type) {
    case 'time': {
      const days = cleanDays(t.days);
      return whole(t.hour, 0, 23) && whole(t.minute, 0, 59) && days ? { type: 'time', hour: t.hour, minute: t.minute, days } : null;
    }
    case 'prayer':
      return oneOf<PrayerName | 'all'>(t.prayer, [...PRAYERS, 'all']) && whole(t.offsetMinutes, -120, 120) ? { type: 'prayer', prayer: t.prayer, offsetMinutes: t.offsetMinutes } : null;
    case 'charging':
    case 'headphones':
      return oneOf(t.state, ['connected', 'disconnected'] as const) ? { type: t.type, state: t.state } : null;
    case 'battery':
      return oneOf(t.direction, ['below', 'above'] as const) && whole(t.level, 1, 100) ? { type: 'battery', direction: t.direction, level: t.level } : null;
    case 'wifi':
      return oneOf(t.state, ['connected', 'disconnected'] as const) ? { type: 'wifi', state: t.state, ssid: typeof t.ssid === 'string' ? t.ssid.slice(0, 64) : '' } : null;
    case 'unlock':
      return { type: 'unlock' };
    case 'powerSave':
      return oneOf(t.state, ['on', 'off'] as const) ? { type: 'powerSave', state: t.state } : null;
    default:
      return null;
  }
}

function cleanAction(raw: unknown): Action | null {
  const a = (raw ?? {}) as Record<string, unknown>;
  switch (a.type) {
    case 'ringer':
      return oneOf(a.mode, ['normal', 'vibrate', 'silent'] as const) ? { type: 'ringer', mode: a.mode } : null;
    case 'dnd':
    case 'flashlight':
    case 'autoRotate':
      return typeof a.on === 'boolean' ? { type: a.type, on: a.on } : null;
    case 'mediaVolume':
    case 'ringVolume':
    case 'brightness':
      return whole(a.percent, 0, 100) ? { type: a.type, percent: a.percent } : null;
    case 'notify':
      return typeof a.title === 'string' ? { type: 'notify', title: a.title.slice(0, 80), body: typeof a.body === 'string' ? a.body.slice(0, 300) : '' } : null;
    case 'vibrate':
      return oneOf(a.pattern, ['short', 'long', 'pulse', 'heartbeat'] as const) ? { type: 'vibrate', pattern: a.pattern } : null;
    case 'speak':
      return typeof a.text === 'string' ? { type: 'speak', text: a.text.slice(0, 300) } : null;
    default:
      return null;
  }
}

/** Returns false for limits that cannot be read: dropping them would make the rule run more often than meant. */
function cleanConditions(raw: unknown): Conditions | undefined | false {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') return false;
  const c = raw as { days?: unknown; window?: { start?: unknown; end?: unknown } | null };
  const days = cleanDays(c.days);
  if (!days) return false;
  const out: Conditions = {};
  if (days.length > 0) out.days = days;
  if (c.window !== undefined && c.window !== null) {
    const { start, end } = c.window;
    if (!whole(start, 0, 1439) || !whole(end, 0, 1439)) return false;
    out.window = { start, end };
  }
  return out;
}

export interface ExportFile {
  app: 'basalt-autopilot';
  version: 1;
  rules: Rule[];
}

export function exportRules(rules: Rule[]): string {
  const file: ExportFile = { app: 'basalt-autopilot', version: 1, rules };
  return JSON.stringify(file, null, 2);
}

/** Checks one rule from outside the app. Returns null when anything is missing or invalid. */
function cleanRule(raw: unknown, override: { id?: string; enabled?: boolean } = {}): Rule | null {
  const r = raw as Partial<Rule>;
  const trigger = cleanTrigger(r?.trigger);
  const conditions = cleanConditions(r?.conditions);
  const actions = Array.isArray(r?.actions) ? r.actions.map(cleanAction).filter((a) => a !== null) : [];
  if (!trigger || conditions === false || typeof r.name !== 'string' || actions.length === 0) return null;
  const id = override.id ?? (typeof r.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(r.id) ? r.id : null);
  if (!id) return null;
  const rule: Rule = {
    id,
    name: r.name.slice(0, 60),
    enabled: override.enabled ?? r.enabled === true,
    trigger,
    conditions,
    actions,
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    ...(typeof r.restoreAfterMinutes === 'number' && Number.isInteger(r.restoreAfterMinutes) && r.restoreAfterMinutes > 0 ? { restoreAfterMinutes: r.restoreAfterMinutes } : null),
  };
  return validate(rule).length > 0 ? null : rule;
}

/**
 * Parse rules pasted by the user. Everything is checked, because the text comes from outside the app.
 * Imported rules get fresh ids and start disabled, so nothing runs until the user reviews it.
 */
export function importRules(text: string, newId: () => string): { rules: Rule[]; skipped: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That is not Autopilot rules text. Use “Export rules” on the other phone and copy all of it.');
  }
  const list = (parsed as Partial<ExportFile>)?.app === 'basalt-autopilot' ? (parsed as ExportFile).rules : null;
  if (!Array.isArray(list)) throw new Error('That is not Autopilot rules text.');
  const rules: Rule[] = [];
  let skipped = 0;
  for (const raw of list.slice(0, 200)) {
    const rule = cleanRule(raw, { id: newId(), enabled: false });
    if (rule) rules.push(rule);
    else skipped++;
  }
  return { rules, skipped };
}


// ---------------------------------------------------------------------------------------------
// Backup file: every rule (with its on/off state) plus the prayer-time settings, for a new phone.
// ---------------------------------------------------------------------------------------------

export interface BackupSettings {
  location: Location;
  method: CalcMethod;
  school: AsrSchool;
}

export interface BackupFile {
  format: 'autopilot-backup';
  version: 1;
  exportedAt: number;
  appVersion: string;
  rules: Rule[];
  settings: BackupSettings;
}

const METHOD_IDS: CalcMethod[] = ['karachi', 'mwl', 'isna', 'egypt', 'makkah'];
const SCHOOLS: AsrSchool[] = ['standard', 'hanafi'];

export function makeBackup(rules: Rule[], settings: BackupSettings, appVersion: string, now = Date.now()): string {
  const file: BackupFile = { format: 'autopilot-backup', version: 1, exportedAt: now, appVersion, rules, settings };
  return JSON.stringify(file, null, 2);
}

function cleanLocation(raw: unknown): Location | null {
  const l = raw as Partial<Location> | null;
  if (!l || typeof l.lat !== 'number' || typeof l.lng !== 'number' || !Number.isFinite(l.lat) || !Number.isFinite(l.lng)) return null;
  if (Math.abs(l.lat) > 90 || Math.abs(l.lng) > 180) return null;
  return { name: typeof l.name === 'string' && l.name.trim() ? l.name.slice(0, 60) : `${l.lat.toFixed(3)}, ${l.lng.toFixed(3)}`, lat: l.lat, lng: l.lng };
}

/**
 * Reads a backup file. Rules keep their id and on/off state (it is the person's own backup), but
 * every rule and setting is still checked; anything invalid is dropped. Throws for other files.
 */
export function readBackup(text: string): { exportedAt: number; rules: Rule[]; skipped: number; settings: Partial<BackupSettings> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This is not an Autopilot backup file.');
  }
  const f = (parsed ?? {}) as Partial<BackupFile>;
  if (f.format !== 'autopilot-backup') throw new Error('This is not an Autopilot backup file.');
  if (typeof f.version === 'number' && f.version > 1) throw new Error('This backup was made by a newer Autopilot. Update the app, then try again.');
  const list = Array.isArray(f.rules) ? f.rules.slice(0, 500) : [];
  const rules: Rule[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const raw of list) {
    const rule = cleanRule(raw);
    if (!rule || seen.has(rule.id)) {
      skipped++;
      continue;
    }
    seen.add(rule.id);
    rules.push(rule);
  }
  const s = (f.settings ?? {}) as Partial<BackupSettings>;
  const settings: Partial<BackupSettings> = {};
  const location = cleanLocation(s.location);
  if (location) settings.location = location;
  if (METHOD_IDS.includes(s.method as CalcMethod)) settings.method = s.method;
  if (SCHOOLS.includes(s.school as AsrSchool)) settings.school = s.school;
  return { exportedAt: typeof f.exportedAt === 'number' ? f.exportedAt : 0, rules, skipped, settings };
}

/** Rules already on this phone (same id) are kept as they are, so restoring twice adds nothing. */
export function mergeRules(current: Rule[], incoming: Rule[]): { rules: Rule[]; added: number } {
  const have = new Set(current.map((r) => r.id));
  const fresh = incoming.filter((r) => !have.has(r.id));
  return { rules: [...current, ...fresh], added: fresh.length };
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `autopilot-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
