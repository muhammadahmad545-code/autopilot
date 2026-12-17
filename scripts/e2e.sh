# Autopilot end-to-end: save a recipe, trigger it with a simulated charger, check the activity
# log, then pause for an hour and resume. Sourced by smoke.sh (helpers come from there).

# Scroll until a text sits between the header and the tab bar, then tap it (lists are longer than the screen).
tap_visible() {
  for i in $(seq 1 12); do
    dump
    xy=$(python3 - "$1" <<'PY'
import re, sys
xml = open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'text="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
    y=${xy#* }
    if [ -n "$xy" ] && [ "$y" -gt 90 ] && [ "$y" -lt 540 ]; then adb shell input tap $xy; echo "tapped '$1' at $xy"; return 0; fi
    if [ -n "$xy" ] && [ "$y" -le 90 ]; then adb shell input swipe 160 250 160 400 300; else adb shell input swipe 160 450 160 300 300; fi
    sleep 1
  done
  echo "could not reach '$1'"; return 1
}
adb shell dumpsys battery unplug >/dev/null 2>&1
tap_text "Recipes"; sleep 4
expect "Charging confirmation" 6 "recipes list shows"
tap_visible "Charging confirmation"; sleep 4
expect "Test now" 15 "rule editor opens from a recipe"
tap_text "Save"; sleep 4
tap_text "Rules"; sleep 4
expect "Charging confirmation" 10 "saved rule appears on the Rules tab"
scroll_top
shot e2e-rule-saved

# Plugging in the charger must fire the rule through the background watcher.
adb shell dumpsys battery set ac 1; sleep 10
tap_text "Activity"; sleep 4
expect "Charger connected" 15 "charger rule ran and was logged"
scroll_top
shot e2e-activity

adb shell dumpsys battery reset >/dev/null 2>&1

# Timed pause and resume.
tap_text "Rules"; sleep 3
scroll_top
tap_text "Pause all rules"; sleep 2
expect "For 1 hour" 10 "pause menu opens"
tap_text "For 1 hour"; sleep 3
expect "Resumes by itself" 10 "timed pause shows when it resumes"
shot e2e-paused
tap_text "Resume all rules"; sleep 3
expect "Running on this phone" 10 "resume brings rules back"

# A broken rule must not save: a reminder with no title.
tap_text "New rule"; sleep 4
tap_visible "Show a reminder"; sleep 2
tap_text "Save"; sleep 2
expect "Give the rule a name" 8 "editor rejects an unnamed rule"
adb shell input keyevent KEYCODE_BACK; sleep 2
# Unsaved changes are never lost silently: leaving asks first.
expect "Discard changes?" 8 "leaving an unsaved rule asks first"
tap_text "Discard" || tap_text "DISCARD"; sleep 2

# Battery saver trigger: save the recipe, switch battery saver on, check the log.
adb shell dumpsys battery unplug >/dev/null 2>&1
tap_text "Recipes"; sleep 4
tap_visible "Battery saver helper"; sleep 4
expect "Test now" 15 "battery saver recipe opens"
tap_text "Save"; sleep 4
adb shell settings put global low_power 1; sleep 10
tap_text "Activity"; sleep 4
expect "Battery saver turned on" 15 "battery saver rule ran and was logged"
shot e2e-power-save
runs=$(grep -o 'text="Battery saver turned on"' "$OUT/e2e-power-save.xml" | wc -l | tr -d ' ')
[ "$runs" = 1 ] && pass "battery saver rule runs once per change" || fail "battery saver rule runs once per change (logged $runs times)"
adb shell settings put global low_power 0
adb shell dumpsys battery reset >/dev/null 2>&1

# Launcher shortcuts and the home-screen widget are registered.
adb shell dumpsys shortcut > "$OUT/shortcuts.txt" 2>/dev/null
grep -A40 "Package: dev.basalt.autopilot" "$OUT/shortcuts.txt" | grep -q "id=new-rule" && pass "launcher shortcuts installed" || fail "launcher shortcuts installed"
adb shell dumpsys appwidget > "$OUT/appwidget.txt" 2>/dev/null
grep -q "dev.basalt.autopilot/expo.modules.autopilotengine.StatusWidget" "$OUT/appwidget.txt" && pass "home-screen widget is offered" || fail "home-screen widget is offered"

# Quick Settings tile pauses for an hour, and a second tap resumes.
TILE=dev.basalt.autopilot/expo.modules.autopilotengine.PauseTileService
# The status card is at the very top of the Rules screen; swipe well within the list to get there.
to_the_top() { for i in 1 2 3 4 5 6 7 8; do adb shell input swipe 160 150 160 620 250; done; sleep 2; }
# Android ignores taps on a tile it has not loaded yet, and it loads one when the panel opens, so open
# the panel first, as a person would.
click_tile() {
  adb shell cmd statusbar expand-settings >/dev/null 2>&1; sleep 4
  adb shell cmd statusbar click-tile $TILE >/dev/null 2>&1; sleep 3
  adb shell cmd statusbar collapse >/dev/null 2>&1; sleep 1
  adb shell monkey -p dev.basalt.autopilot -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 4
  tap_text "Rules"; sleep 3
  to_the_top
}
adb shell cmd statusbar add-tile $TILE >/dev/null 2>&1; sleep 3
click_tile
# Click once more only when the app itself still says it is running; a blind retry could undo a late click.
if ! wait_contains "Resumes by itself" 6 && has_text "Running on this phone"; then
  echo "tile click did not register; clicking again"
  click_tile
fi
expect "Resumes by itself" 10 "Quick Settings tile pauses rules for an hour"
shot e2e-tile-paused
click_tile
expect "Running on this phone" 10 "a second tap on the tile resumes"

# Backup to a file and restore: save through Android's Save screen, restore the same file (nothing is
# added twice), then restore a backup from "another phone" with one extra rule.
tap_alert() { tap_text "$1" || tap_text "$(echo "$1" | tr '[:lower:]' '[:upper:]')"; }
# Scroll until a row's text sits between the header and the tab bar, then tap it.
tap_row() {
  for i in $(seq 1 12); do
    dump
    xy=$(python3 - "$1" <<'PY'
import re, sys
xml = open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'text="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
    y=${xy#* }
    if [ -n "$xy" ] && [ "$y" -gt 90 ] && [ "$y" -lt 540 ]; then adb shell input tap $xy; echo "tapped row '$1' at $xy"; return 0; fi
    if [ -n "$xy" ] && [ "$y" -le 90 ]; then adb shell input swipe 160 250 160 400 300; else adb shell input swipe 160 450 160 300 300; fi
    sleep 1
  done
  echo "could not reach row '$1'"; return 1
}
open_in_picker() {
  if ! has_text "$1"; then tap_text "Show roots"; sleep 2; tap_text "Downloads" || tap_text "Download"; sleep 4; fi
  tap_text "$1"; sleep 4
}
adb shell "find /sdcard/Download -name 'autopilot-backup-*' -delete" >/dev/null 2>&1
adb shell am force-stop dev.basalt.autopilot; sleep 1
adb shell monkey -p dev.basalt.autopilot -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
wait_contains "Settings" 20 >/dev/null
tap_text "Settings"; sleep 3
tap_row "Back up to a file"; sleep 5
shot e2e-backup-save-screen
tap_alert "Save"; sleep 3
expect "are in the file" 20 "backup saved through Android's Save screen"
tap_alert "OK"; sleep 1
BACKUP=$(adb shell "find /sdcard/Download -name 'autopilot-backup-*.json'" 2>/dev/null | tr -d '\r' | head -1)
if [ -n "$BACKUP" ] && adb shell cat "$BACKUP" | grep -q "Charging confirmation"; then pass "backup file holds the rules ($BACKUP)"; else fail "backup file holds the rules"; fi

# The same file again: everything is already here.
tap_row "Restore from a backup"; sleep 5
open_in_picker "$(basename "${BACKUP:-autopilot-backup.json}")"
expect "Restore this backup?" 15 "the backup opens and asks before restoring"
tap_alert "Restore"; sleep 2
expect "0 rules added" 15 "restoring the same backup twice adds nothing"
tap_alert "OK"; sleep 1

# A backup from another phone with one more rule.
adb exec-out cat "$BACKUP" > "$OUT/backup.json" 2>/dev/null
python3 - "$OUT/backup.json" "$OUT/autopilot-backup-other-phone.json" <<'PY'
import json, sys
b = json.load(open(sys.argv[1]))
r = dict(b['rules'][0]); r['id'] = 'other-phone-rule-1'; r['name'] = 'From my old phone'; r['enabled'] = False
b['rules'] = [r]
json.dump(b, open(sys.argv[2], 'w'))
PY
adb push "$OUT/autopilot-backup-other-phone.json" /sdcard/Download/autopilot-backup-other-phone.json >/dev/null
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1; sleep 3
tap_row "Restore from a backup"; sleep 5
open_in_picker "autopilot-backup-other-phone.json"
expect "Restore this backup?" 15 "the other phone's backup opens"
tap_alert "Restore"; sleep 2
expect "1 rule added" 15 "the other phone's rule is restored"
tap_alert "OK"; sleep 1
tap_text "Rules"; sleep 3
expect "From my old phone" 15 "the restored rule is on the Rules tab"
shot e2e-restored-rule

# Appearance: change accent, font, background, depth and navigation; the screen previews the draft,
# Apply uses it everywhere, and it is still there after the app restarts.
# Swatches and font rows are found by their accessibility label (content-desc), not their text.
desc_y() { dump; python3 - "$1" <<'PY'
import re, sys
xml = open('/tmp/ui.xml', encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'content-desc="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        x1, y1, x2, y2 = map(int, b.groups())
        print((x1 + x2) // 2, (y1 + y2) // 2, 'selected' if ('selected="true"' in n or 'checked="true"' in n) else 'no')
        break
PY
}
# Scroll until the labelled control sits in the upper two thirds of the screen, then tap it.
tap_desc() {
  local last=""
  for i in $(seq 1 12); do
    read -r x y _ <<<"$(desc_y "$1")"
    # Tap once it is in the upper part of the screen, or when scrolling no longer moves it (end of list).
    if [ -n "$y" ] && { { [ "$y" -gt 80 ] && [ "$y" -lt 420 ]; } || [ "$y" = "$last" ]; }; then adb shell input tap $x $y; echo "tapped '$1'"; sleep 1; return 0; fi
    last="$y"
    if [ -n "$y" ] && [ "$y" -le 80 ]; then adb shell input swipe 160 250 160 450 300; else adb shell input swipe 160 450 160 250 300; fi
    sleep 1
  done
  echo "could not reach '$1'"; return 1
}
is_selected_desc() {
  for i in $(seq 1 12); do
    read -r x y state <<<"$(desc_y "$1")"
    if [ -n "$y" ]; then [ "$state" = selected ]; return; fi
    adb shell input swipe 160 450 160 250 300; sleep 1
  done
  return 1
}
adb shell am force-stop $PKG; sleep 1
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
tap_desc "Appearance" || { scroll_to "Appearance" >/dev/null; tap_text "Appearance"; }
sleep 3
expect "your way" 15 "Appearance screen opens with a live preview"
shot e2e-appearance-default
tap_desc "Teal accent"
tap_desc "Manrope font"
tap_desc "Warm background"
tap_desc "Glass"
tap_desc "Floating"
shot e2e-appearance-draft
expect "Apply" 5 "changes wait for Apply"
tap_text "Apply"; sleep 2
expect_not "Discard" 2 "Apply saves the draft"
adb shell input keyevent KEYCODE_BACK; sleep 2
shot e2e-appearance-applied
adb shell am force-stop $PKG; sleep 1
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
tap_text "Settings"; sleep 3
tap_desc "Appearance" || { scroll_to "Appearance" >/dev/null; tap_text "Appearance"; }
sleep 3
scroll_top
if is_selected_desc "Teal accent"; then pass "accent choice survives a restart"; else fail "accent choice survives a restart"; fi
if is_selected_desc "Manrope font"; then pass "font choice survives a restart"; else fail "font choice survives a restart"; fi
if is_selected_desc "Floating"; then pass "navigation choice survives a restart"; else fail "navigation choice survives a restart"; fi
# Dark mode with the same choices, for the screenshots.
scroll_top
tap_desc "Dark"; tap_text "Apply"; sleep 2
scroll_top; shot e2e-appearance-dark
tap_desc "Reset to default"; tap_text "Apply"; sleep 2
scroll_top
if is_selected_desc "Autopilot accent"; then pass "Reset to default returns to the app colour"; else fail "Reset to default returns to the app colour"; fi
adb shell input keyevent KEYCODE_BACK; sleep 1

# 1.7: any battery level (83%, not only steps of 5) and "put things back afterwards".
# Android keeps the ringer mode in a global setting: 0 silent, 1 vibrate, 2 normal.
ringer_mode() { case "$(adb shell settings get global mode_ringer | tr -d '\r')" in 0) echo SILENT;; 1) echo VIBRATE;; 2) echo NORMAL;; *) echo UNKNOWN;; esac; }
# Hide the keyboard without pressing Back on the editor itself (that would ask to discard).
kb_hide() { adb shell dumpsys input_method | grep -qE "mInputShown=true|isInputShown=true" && adb shell input keyevent KEYCODE_BACK; sleep 1; }
adb shell appops set $PKG SCHEDULE_EXACT_ALARM allow >/dev/null 2>&1
adb shell am force-stop $PKG; sleep 1
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
wait_contains "Rules" 20 >/dev/null
tap_text "Rules"; sleep 2
scroll_top
tap_text "New rule"; sleep 4
tap_desc "Name" || tap_text "e.g. Quiet at night"; sleep 1
type_text "Battery 83"; sleep 1
kb_hide
tap_desc "Battery level" || tap_text "Battery level"; sleep 2
tap_desc "Battery level: 20%. Tap to type a value"; sleep 2
adb shell input keyevent KEYCODE_MOVE_END
for i in 1 2 3; do adb shell input keyevent KEYCODE_DEL; done
type_text "83"; adb shell input keyevent KEYCODE_ENTER; sleep 2
kb_hide
if desc_y "Battery level: 83%. Tap to type a value" | grep -q .; then pass "battery level can be set to any value (83%)"; else fail "battery level can be set to any value (83%)"; fi
shot e2e-battery-83
tap_desc "Vibrate" || tap_text "Vibrate"; sleep 1
# Saved while the battery is exactly at 83%: the very next drop must already count.
adb shell dumpsys battery unplug >/dev/null 2>&1
adb shell dumpsys battery set level 83; sleep 5
tap_text "Save"; sleep 3
expect "Battery 83" 10 "the 83% rule is saved"
adb shell dumpsys battery set level 82; sleep 10
tap_text "Activity"; sleep 3
scroll_top
expect "Battery at 82%" 15 "the 83% rule runs when the battery drops to 82%"
shot e2e-battery-83-ran
adb shell dumpsys battery reset >/dev/null 2>&1

# Put things back: a rule sets Vibrate and puts the ringer back after 1 minute, even with the app closed.
adb shell cmd audio set-ringer-mode NORMAL >/dev/null 2>&1 || adb shell settings put global mode_ringer 2
sleep 1
before=$(ringer_mode); echo "ringer before: $before"
tap_text "Rules"; sleep 2
scroll_top
tap_text "New rule"; sleep 4
tap_desc "Ringer mode" || tap_text "Ringer mode"; sleep 2
tap_desc "Put things back afterwards" || tap_text "Put things back afterwards"; sleep 2
for i in 1 2 3 4 5 6; do has_text "after 30 min" && break; adb shell input swipe 160 450 160 250 300; sleep 1; done
tap_desc "Put back after: after 30 min. Tap to type a value"; sleep 2
adb shell input keyevent KEYCODE_MOVE_END
for i in 1 2 3; do adb shell input keyevent KEYCODE_DEL; done
type_text "1"; adb shell input keyevent KEYCODE_ENTER; sleep 2
kb_hide
if desc_y "Put back after: after 1 min. Tap to type a value" | grep -q .; then pass "put-back time can be set to 1 minute"; else fail "put-back time can be set to 1 minute"; shot fail-put-back-1-min; fi
shot e2e-restore-rule
tap_text "Test now"; sleep 3
during=$(ringer_mode); echo "ringer during: $during"
if [ "$during" = "VIBRATE" ]; then pass "the rule set the ringer to vibrate"; else fail "the rule set the ringer to vibrate (got $during)"; fi
# Leave the app and let Android close it, as it does with apps in the background. (A force-stop
# would also cancel the app's alarms, which a normal close never does.)
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell am kill $PKG; sleep 1
for i in $(seq 1 30); do [ "$(ringer_mode)" = "NORMAL" ] && break; sleep 5; done
after=$(ringer_mode); echo "ringer after: $after"
if [ "$after" = "NORMAL" ]; then pass "the ringer went back to how it was, with the app closed"; else fail "the ringer went back to how it was (got $after)"; fi
# Start fresh (the restored task would reopen the unsaved test rule, which has no tab bar).
adb shell am force-stop $PKG; sleep 1
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
wait_contains "Activity" 20 >/dev/null
tap_text "Activity"; sleep 3
scroll_top
expect "Back to how it was" 10 "the activity log shows the put-back"
shot e2e-restore-log
tap_text "Rules"; sleep 2

# Updates: Settings shows "Check for updates" with the version and size and a Check button, and no
# GitHub wording. Then a real update download (the latest release, via the test intent extra) keeps
# going while the app is left and the screen is off, and is ready to install afterwards.
adb shell am force-stop $PKG; sleep 1
adb shell am start -n $PKG/.MainActivity --ez basalt.update.test true >/dev/null 2>&1; sleep 8
wait_contains "Settings" 20 >/dev/null
tap_text "Settings"; sleep 3
tap_desc "Check" >/dev/null
expect "Check for updates" 10 "Settings shows Check for updates"
if has_text " MB"; then pass "the installed version and size are shown"; else fail "the installed version and size are shown"; fi
shot e2e-updates-row
dump; if grep -qi "github" /tmp/ui.xml; then fail "Settings does not mention GitHub"; else pass "Settings does not mention GitHub"; fi
# GitHub's API sometimes rate-limits the shared CI address; wait and check again.
for i in 1 2 3; do
  wait_contains "is available" 10 && break
  if [ "$i" -lt 3 ] && has_text "Update problem"; then tap_text "Dismiss"; sleep 20; tap_desc "Check" >/dev/null || tap_text "Check"; sleep 5; fi
done
# Only GitHub's exact rate-limit answer skips the download; any other update problem still fails.
if ! has_text "is available" && has_text "The update server is busy right now"; then
  shot e2e-update-rate-limited
  echo "::warning title=Update test skipped::GitHub rate-limited this runner, so the update download was not tested in this run."
  echo "E2E SKIP: update download (GitHub rate-limited this runner)"
else
  expect "is available" 30 "Check finds the update (test mode)"
  shot e2e-update-available
  # Slow the emulator's network (about 14 Mbit/s) so the download is still running when the app is left.
  adb emu network speed hsdpa >/dev/null 2>&1
  tap_desc "Update"; sleep 2
  # On the CI network the whole APK can arrive within a second or two, so either the downloading
  # state or the finished state counts as a good start; what matters is that it never errors.
  if wait_contains "continues in the background" 5; then
    pass "the download starts and says it continues in the background"
    shot e2e-update-downloading
    if adb shell dumpsys notification --noredact | grep -qE "Updating |Update ready"; then pass "download progress is in the notification shade"; else fail "download progress is in the notification shade"; fi
  elif has_text "Ready to install"; then
    pass "the download finished straight away (fast network)"
    shot e2e-update-downloading
  else
    fail "the download starts (saw neither downloading nor ready)"
    shot fail-update-download
  fi
  adb shell input keyevent KEYCODE_HOME; sleep 1
  adb shell input keyevent 223; sleep 30
  adb shell input keyevent 224; sleep 2
  adb shell wm dismiss-keyguard >/dev/null 2>&1; sleep 1
  for i in $(seq 1 20); do adb shell dumpsys notification --noredact | grep -q "Update ready" && break; sleep 3; done
  if adb shell dumpsys notification --noredact | grep -q "Update ready"; then pass "an Update ready notification appears"; else fail "an Update ready notification appears"; fi
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 6
  wait_contains "Settings" 20 >/dev/null
  tap_text "Settings"; sleep 3
  for i in $(seq 1 6); do has_text "Ready to install" && break; adb shell input swipe 160 450 160 250 300; sleep 1; done
  expect "Ready to install" 60 "after leaving the app with the screen off, the update is ready to install"
  expect "Install update" 10 "Install update is offered"
  expect_not "Update problem" 1 "leaving the app did not turn the download into an error"
  shot e2e-update-ready
  adb emu network speed full >/dev/null 2>&1
fi
