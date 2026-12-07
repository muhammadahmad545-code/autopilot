<p align="center"><img src="assets/icon.png" width="112" alt="Autopilot logo: an aircraft attitude indicator"></p>

# Autopilot

“When this happens, do that” rules for your Android phone. Silence it for prayer, dim it at bedtime, remind you to unplug at 80%, go quiet when you reach the office. Everything runs on the phone: no account, no server, no tracking.

**[Download the latest APK](https://github.com/muhammadahmad545-code/autopilot/releases/latest)**

Pick the file ending in **`-arm64-v8a.apk`**: that is the right one for almost every phone from the last several years. `-armeabi-v7a.apk` is for older 32-bit phones and `-x86_64.apk` for emulators and Chromebooks. Installed apps update themselves to the matching file.

## What's new in 1.7

- **Any battery level:** "when the battery drops below 83%" now works: pick any level from 1 to 100%. Tap − or +, hold to go faster, or tap the number and type it. Quick picks (10, 15, 20, 30, 50, 80, 85, 90%) are one tap away. Volumes, brightness, times (any minute, not only every 5) and prayer offsets also take any value.
- **Put things back afterwards:** one rule can now silence the phone 5 minutes before Maghrib and put it back 30 minutes later. Turn on *Put things back afterwards* and choose when (1 minute to 12 hours). Autopilot remembers the ringer, Do Not Disturb, volumes, brightness, rotation and flashlight from just before the rule ran and restores them on time, even if the app is closed or the phone restarts. If you change one of them yourself in the meantime, your change is kept. The rule reads "5 min before Maghrib → Silent for 30 min, then back to how it was".
- **Every prayer in one rule:** choose *Every prayer* for Fajr, Dhuhr, Asr, Maghrib and Isha together. New recipe: *Silent for every prayer*. *Silent for Maghrib* and *Silent for Jumu'ah* now put the ringer back by themselves.
- **Prayer times for where you are:** Settings → *Use this phone's location*, instead of typing coordinates.
- **Safer editing:** leaving a rule with unsaved changes asks first; a setting such as Ringer mode can be added only once per rule; the battery trigger explains when it runs if the battery is already past the level.
- Pausing "until 7:00" at night now means this morning, not tomorrow.

## What's new in 1.6

- **Backup to a file for a new phone:** Settings → *Back up to a file* saves every rule (with its on/off state) and your prayer-time settings through Android's "Save to" screen. On the new phone, *Restore from a backup* brings them back. Rules already on the phone are kept, so restoring twice adds nothing; every rule in the file is checked before it is used. Sharing rules as text with someone else still works (*Share rules* / *Import*); those rules start turned off for review.
- **Updates keep going in the background:** after you tap Update you can leave the app or let the phone sleep; the download continues (progress is in the notification shade) and a notification says when it is ready to install. Opening the app picks it up where it is.
- **Clearer Updates section:** Settings → Updates shows *Check for updates* with your version and the app's size, and a Check button. Release notes are tidied and hidden while downloading.
- **Fix:** pausing or resuming from the Quick Settings tile while Autopilot is open now updates the Rules screen within a few seconds (before, it showed the old status until you left the app).

## What's new in 1.4

- **Appearance, your way:** Settings → Appearance. Pick the theme (system, light, dark), an accent from 12 presets or any colour with the colour picker, a background tone (neutral, warm, cool, tinted or pure black), the font (Inter, Manrope, Space Grotesk, Lora or the system font), text size and bold text, density, corner shape, depth (flat, soft shadows or glass), the navigation bar style and animations.
- **Live preview:** the Appearance screen redraws itself with your choices before you press Apply, and Reset to default is one tap away. Custom colours are adjusted just enough to stay readable in both themes.
- **Calmer motion when you want it:** reduced motion (or Android's Remove animations) turns sliding, scaling and springs into simple fades.

## What's new in 1.3

- **A real logo:** an aircraft attitude indicator, the instrument an autopilot flies by.
- **Home-screen widget:** shows how many rules are on and what runs next, with a one-tap Pause/Resume.
- **Quick Settings tile:** on while rules run; tap to pause for an hour, tap again to resume.
- **Shortcuts on the app icon:** long-press for *New rule* and *Recipes*.
- **New trigger:** battery saver turns on or off.
- **New action:** say something out loud with the phone's text-to-speech voice.
- **Two new recipes:** *Battery saver helper* and *Say “unplug”*.
- **1.3.1:** a battery saver change runs its rules once (Android can announce the same change several times).

## What's new in 1.2

- **Calmer, cleaner design:** plain surfaces, a docked tab bar, clear type and no distracting motion.
- **Pause for a while:** pause every rule for 1 hour, 3 hours or until 7:00 tomorrow; it resumes by itself.
- **Tested end to end on every build:** an Android emulator runs the app like a user before any release.

## What's new in 1.1

- **Redesigned** with tab navigation (Rules, Activity, Recipes, Settings), a status ring, today's prayer times with a countdown, and when each rule last ran.
- **No more silent misses.** Late alarms (doze) run late instead of never; rules missed while the phone was off are logged as missed; rules and alarms are restored before the first unlock after a reboot (direct boot).
- **Battery rules fire once per crossing**, then wait for the level to move 3% back before re-arming.
- **Wi-Fi rules** read the network name from the connection itself and ignore brief drops (45-second debounce).
- **New:** “phone unlocked” trigger, vibrate and auto-rotate actions, three new recipes, duplicate a rule, export and import rules as text.
- **Correct permissions:** ringer and ring-volume changes now ask for Do Not Disturb access, as Android requires; location-services status is checked for Wi-Fi names.

## What it does

| Triggers | Actions |
|---|---|
| Time of day, on chosen weekdays | Ringer: ring, vibrate or silent |
| Prayer times, with an offset (calculated offline) | Do Not Disturb on or off |
| Charger plugged in or unplugged | Media and ring volume |
| Battery drops below or reaches a level | Screen brightness |
| Headphones connect or disconnect (wired, USB, Bluetooth) | Flashlight on or off |
| Joining or leaving Wi-Fi, any network or by name | Reminder notification |

- **Conditions** on any rule: only on certain days, only between certain hours (windows may cross midnight).
- **Recipes** for common setups, ready to adjust.
- **Test now** runs a rule's actions immediately so you can check it before relying on it.
- **Activity log** shows every run, what caused it, and exactly which action failed and why.
- **Permission health**: each rule declares what it needs, and the app tells you what is missing instead of failing silently.
- **Self-updating** from this repository's releases.

## How it works

The rules engine is native Kotlin and does not depend on the React Native side being alive:

```
Rules (JSON)  ──setRules──▶  Engine (SharedPreferences)
                               ├─ AlarmManager ── exact alarm for the next time/prayer rule
                               ├─ WatchService ── foreground service; charger, battery,
                               │                  headphone and Wi-Fi listeners
                               └─ BootReceiver ── re-arms after reboot, update or time-zone change
```

- **Clock rules** compute their next occurrence in the device's local time and arm one exact alarm for the earliest rule. When it fires, every rule due in that window runs once (tracked per rule, so a late alarm never runs a rule twice) and the next alarm is armed.
- **Event rules** need a foreground service, because Android no longer delivers charger, battery or connectivity broadcasts to background apps. The service only runs while an enabled rule needs it, and stops itself otherwise.
- **Battery rules** fire on the crossing, not the level: “below 20%” fires once when the level goes from 20 to 19, not on every update after that.
- **Prayer times** are calculated on the phone with the standard astronomical method (sun declination and equation of time), with five calculation methods and Hanafi or standard Asr. The next 120 days are precomputed and refreshed each time the app opens.

## Built with

- React Native 0.88 + Expo SDK 58, TypeScript, Expo Router
- Kotlin Expo module for the engine, alarms, receivers and foreground service
- [Basalt Core](https://github.com/muhammadahmad545-code/basalt-core) for the shared theme, UI kit, settings and updater
- Tests for prayer-time accuracy against published Lahore timetables, rule descriptions, permission requirements and validation of every recipe

## Permissions

Each is requested only when a rule needs it.

| Permission | Used for |
|---|---|
| Notifications | Reminder actions and the required “Autopilot is on” notice |
| Alarms & reminders | Running time and prayer rules on the exact minute |
| Unrestricted battery | Keeping event rules alive in the background |
| Do Not Disturb access | Do Not Disturb and fully silent mode |
| Modify system settings | Brightness and auto-rotate |
| Location | Matching a Wi-Fi network by name (Android treats the name as location) |

Text-to-speech uses the voice already installed on the phone (usually Google's); nothing is sent anywhere.

## Honest limits

- Android may delay alarms in deep sleep; Autopilot runs late rules late (and logs how late) instead of skipping them, and logs rules missed while the phone was off.
- Event rules (charger, battery, battery saver, audio, Wi-Fi, unlock) need the small “Autopilot is on” notification; without unrestricted battery use, some phone makers kill it.
- Android does not let apps turn Wi-Fi, Bluetooth or mobile data on or off, so those are not actions.
- *Say out loud* needs a text-to-speech voice on the phone and plays at the media volume.

Installed from outside the Play Store on Android 13 or later? Android may block some of these as “restricted settings”. Open App info, tap ⋮, choose **Allow restricted settings**, then try again.

## Development

```bash
npm install
npm test
npm run typecheck
npm run prebuild
npx expo run:android
```

Pushing a tag `vX.Y.Z` that matches `package.json` builds a signed APK in GitHub Actions and publishes it as a release.

## License

MIT
