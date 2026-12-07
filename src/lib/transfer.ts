import type { AsrSchool, CalcMethod, Location } from './prayer';
import type { Action, Rule, Trigger } from './types';
import { validate } from './describe';

const TRIGGERS = new Set(['time', 'prayer', 'charging', 'battery', 'headphones', 'wifi', 'unlock', 'powerSave']);
const ACTIONS = new Set(['ringer', 'dnd', 'mediaVolume', 'ringVolume', 'brightness', 'flashlight', 'notify', 'vibrate', 'autoRotate', 'speak']);

export interface ExportFile {
  app: 'basalt-autopilot';
  version: 1;
  rules: Rule[];
}

export function exportRules(rules: Rule[]): string {
  const file: ExportFile = { app: 'basalt-autopilot', version: 1, rules };
  return JSON.stringify(file, null, 2);
}

/**
 * Parse rules pasted by the user. Everything is checked, because the text comes from outside the app.
 * Imported rules get fresh ids and start disabled, so nothing runs until the user reviews it.
 */
/** Checks one rule from outside the app. Returns null when anything is missing or invalid. */
function cleanRule(raw: unknown, override: { id?: string; enabled?: boolean } = {}): Rule | null {
  const r = raw as Partial<Rule>;
  const trigger = r?.trigger as Trigger | undefined;
  const actions = Array.isArray(r?.actions) ? (r.actions as Action[]).filter((a) => a && ACTIONS.has(a.type)) : [];
  if (!trigger || !TRIGGERS.has(trigger.type) || typeof r.name !== 'string' || actions.length === 0) return null;
  const id = override.id ?? (typeof r.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(r.id) ? r.id : null);
  if (!id) return null;
  const rule: Rule = {
    id,
    name: r.name.slice(0, 60),
    enabled: override.enabled ?? r.enabled === true,
    trigger,
    conditions: r.conditions && typeof r.conditions === 'object' ? r.conditions : undefined,
    actions,
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    ...(typeof r.restoreAfterMinutes === 'number' && Number.isInteger(r.restoreAfterMinutes) && r.restoreAfterMinutes > 0 ? { restoreAfterMinutes: r.restoreAfterMinutes } : null),
  };
  return validate(rule).length > 0 ? null : rule;
}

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
