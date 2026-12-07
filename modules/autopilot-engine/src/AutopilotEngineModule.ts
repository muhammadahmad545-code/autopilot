import { NativeModule, requireNativeModule } from 'expo';

export type PermissionKey = 'notifications' | 'doNotDisturb' | 'writeSettings' | 'exactAlarms' | 'batteryUnrestricted' | 'locationServices';
export type PermissionState = Record<PermissionKey, boolean>;

export interface ActionResult {
  action: string;
  error: string | null;
}

type Events = {
  onRun: (event: { entry: string }) => void;
};

declare class AutopilotEngineModule extends NativeModule<Events> {
  setRules(json: string): void;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  pauseUntil(until: number): void;
  pausedUntil(): number;
  getLog(): string;
  clearLog(): void;
  runNow(ruleJson: string): ActionResult[];
  nextAlarm(): number | null;
  getPermissions(): PermissionState;
  openPermission(which: PermissionKey | 'app'): boolean;
  refresh(): void;
  /** Add New rule and Recipes to the launcher icon's long-press menu. */
  installShortcuts(): boolean;
  /** Android's "Save to" screen. Null when cancelled. */
  pickBackupDestination(name: string): Promise<string | null>;
  /** Android's file picker. Null when cancelled. */
  pickBackupFile(): Promise<string | null>;
  writeText(uri: string, text: string): Promise<void>;
  readText(uri: string): Promise<string>;
  /** The phone's position for prayer times, or null when location is off or not allowed. */
  currentLocation(): Promise<{ lat: number; lng: number } | null>;
}

export default requireNativeModule<AutopilotEngineModule>('AutopilotEngine');
