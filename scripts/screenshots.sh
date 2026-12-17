#!/bin/bash
# README screenshots: the normal app on an emulator, with sample rules restored from a backup file and
# real runs caused by a simulated charger and battery. Usage: screenshots.sh <apk>
set -eu
PKG=dev.basalt.autopilot; OUT=$PWD/screenshots
mkdir -p "$OUT"
adb wait-for-device
# Let the emulator settle, and never let a "not responding" pop-up cover a picture.
adb shell settings put global hide_error_dialogs 1
adb shell cmd alarm set-timezone Asia/Karachi || true
sleep 30
adb install -r -g "$1"
# What a person would allow from the app's Permissions screen.
adb shell cmd notification allow_dnd $PKG
adb shell appops set $PKG WRITE_SETTINGS allow
adb shell dumpsys deviceidle whitelist +$PKG >/dev/null
adb shell settings put secure location_mode 3

adb shell settings put global sysui_demo_allowed 1
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
clean_bar() {
  demo enter
  demo clock -e hhmm "$(adb shell date +%H%M | tr -d '\r')"
  demo battery -e level 100 -e plugged false
  demo network -e mobile hide -e wifi show -e level 4 -e fully true
  demo notifications -e visible false
}
snap() { clean_bar; sleep 2; adb exec-out screencap -p > "$OUT/$1.png"; echo "took $1"; }

find_it() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1 || true
  python3 - "$1" <<'PY'
import html, re, sys
hit = None
for n in re.findall(r'<node [^>]*>', open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()):
    names = [html.unescape(v).lower() for v in re.findall(r' (?:text|content-desc)="([^"]*)"', n)]
    if sys.argv[1].lower() in names:
        x1, y1, x2, y2 = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n).groups())
        hit = ((x1 + x2) // 2, (y1 + y2) // 2)
if hit: print(*hit)
PY
}
# tap <text or label>: waits up to a minute for it, then taps the last match.
tap() {
  local xy
  for i in $(seq 1 20); do
    xy=$(find_it "$1")
    if [ -n "$xy" ]; then adb shell input tap $xy; sleep 2; return 0; fi
    sleep 2
  done
  echo "::error::could not find '$1'"; adb exec-out screencap -p > "$OUT/problem.png"; exit 1
}
open_app() { adb shell am force-stop $PKG; sleep 1; adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 8; }

# The battery starts at 60%, unplugged, so the rules below have something to react to.
adb shell dumpsys battery unplug; adb shell dumpsys battery set level 60

python3 - > /tmp/autopilot-backup.json <<'PY'
import json, time
R = [
  ('every-prayer', 'Silent for every prayer', {'type': 'prayer', 'prayer': 'all', 'offsetMinutes': -5}, [{'type': 'ringer', 'mode': 'silent'}], {'restoreAfterMinutes': 30}),
  ('office', 'Quiet at the office', {'type': 'wifi', 'state': 'connected', 'ssid': 'Office-5G'}, [{'type': 'ringer', 'mode': 'vibrate'}], {'conditions': {'days': [1, 2, 3, 4, 5]}}),
  ('unplug-80', 'Unplug at 80%', {'type': 'battery', 'direction': 'above', 'level': 80}, [{'type': 'notify', 'title': 'Battery at 80%', 'body': 'Unplug now to extend battery life.'}], {}),
  ('bedtime', 'Bedtime', {'type': 'time', 'hour': 23, 'minute': 0, 'days': []}, [{'type': 'dnd', 'on': True}, {'type': 'brightness', 'percent': 10}], {}),
  ('low-battery', 'Low battery', {'type': 'battery', 'direction': 'below', 'level': 20}, [{'type': 'brightness', 'percent': 20}, {'type': 'notify', 'title': 'Battery low', 'body': 'Brightness lowered to save power. Plug in soon.'}], {}),
  ('charger-buzz', 'Charging confirmation', {'type': 'charging', 'state': 'connected'}, [{'type': 'vibrate', 'pattern': 'short'}], {}),
  ('headphones', 'Headphones in', {'type': 'headphones', 'state': 'connected'}, [{'type': 'mediaVolume', 'percent': 40}], {}),
  ('morning', 'Good morning', {'type': 'time', 'hour': 7, 'minute': 0, 'days': [1, 2, 3, 4, 5]}, [{'type': 'dnd', 'on': False}, {'type': 'ringer', 'mode': 'normal'}], {}),
]
rules = [dict(id=i, name=n, enabled=i != 'headphones', createdAt=1, trigger=t, actions=a, **x) for i, n, t, a, x in R]
print(json.dumps({'format': 'autopilot-backup', 'version': 1, 'exportedAt': int(time.time() * 1000), 'appVersion': '1.7.1', 'rules': rules,
                  'settings': {'location': {'name': 'Lahore', 'lat': 31.5204, 'lng': 74.3587}, 'method': 'karachi', 'school': 'hanafi'}}))
PY
adb push /tmp/autopilot-backup.json /sdcard/Download/autopilot-backup.json >/dev/null
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1 || true

open_app
tap "Skip"
tap "Settings"
for i in $(seq 1 12); do
  y=$(find_it "Restore from a backup" | cut -d' ' -f2)
  if [ -n "$y" ] && [ "$y" -gt 300 ] && [ "$y" -lt 1900 ]; then break; fi
  adb shell input swipe 540 1700 540 900 400; sleep 1
done
tap "Restore from a backup"; sleep 4
if [ -z "$(find_it autopilot-backup.json)" ]; then tap "Show roots"; tap "Downloads"; sleep 3; fi
tap "autopilot-backup.json"
tap "Restore"
tap "OK"

# Real runs for the activity log.
adb shell dumpsys battery set ac 1; sleep 8
adb shell dumpsys battery set level 80; sleep 8
adb shell dumpsys battery unplug; adb shell dumpsys battery set level 19; sleep 20
adb shell dumpsys battery set level 100; sleep 12

open_app; snap rules
tap "Activity"; sleep 3; snap activity
tap "Recipes"; sleep 3; snap recipes
adb shell am start -W -a android.intent.action.VIEW -d "autopilot://rule/every-prayer" $PKG >/dev/null; sleep 5; snap editor
for i in 1 2 3 4; do adb shell input swipe 540 1700 540 700 400; sleep 1; done
sleep 1; snap editor-end
adb shell cmd uimode night yes; sleep 2
open_app; snap rules-dark
tap "Activity"; sleep 3; snap activity-dark
adb logcat -d | grep -E "FATAL EXCEPTION|ReactNativeJS.*Error" | head -20 || true
ls -la "$OUT"
