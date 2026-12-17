<p align="center"><img src="assets/icon.png" width="112" alt="Autopilot icon: an aircraft attitude indicator"></p>

<h1 align="center">Autopilot</h1>

<p align="center"><b>“When this happens, do that” rules for your Android phone.</b><br>
Silent for every prayer, quiet at the office, a reminder to unplug at 80%. Everything runs on the phone: no account, no server, no tracking.</p>

<p align="center">
<a href="https://github.com/muhammadahmad545-code/autopilot/releases/latest"><img src="https://img.shields.io/github/v/release/muhammadahmad545-code/autopilot?label=Download%20APK&style=for-the-badge&color=4f46e5" alt="Download the latest APK"></a>
<a href="https://github.com/muhammadahmad545-code/autopilot/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/muhammadahmad545-code/autopilot/build.yml?branch=main&style=for-the-badge&label=build%20and%20tests" alt="Build and test status"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4f46e5?style=for-the-badge" alt="MIT licence"></a>
</p>

<p align="center">
<img src="docs/screenshots/rules.png" width="24%" alt="The Rules screen: active rules, today's prayer times and the next run">
<img src="docs/screenshots/editor.png" width="24%" alt="Editing a rule that silences the phone for every prayer">
<img src="docs/screenshots/activity.png" width="24%" alt="Activity: every run, what triggered it and what each action did">
<img src="docs/screenshots/rules-dark.png" width="24%" alt="The Rules screen in the dark theme">
</p>
<p align="center"><sub>Real screens from an Android emulator. The rules are samples; the runs in Activity were caused by a simulated charger and battery.</sub></p>

## Why it is interesting

- **The engine does not need the app.** Rules run in native Kotlin from alarms and a small foreground service, so they work with the app closed, after a restart and before the first unlock.
- **It never misses silently.** A late alarm runs its rule late and says so. A rule missed while the phone was off is logged as missed.
- **It puts things back.** A rule can silence the phone for 30 minutes and then restore the ringer, volumes, brightness and more. Anything you changed yourself in the meantime is kept.
- **Prayer times are calculated on the phone**, checked against published Lahore timetables, with five methods, both Asr options and a rule for northern summer nights that never get fully dark.
- **Tested like a person would use it.** Every code change installs the app on an emulator, plugs in a simulated charger, drains the battery, taps the Quick Settings tile, and checks that the right rules ran.

## Install

1. Download **`autopilot-<version>-arm64-v8a.apk`** from the [latest release](https://github.com/muhammadahmad545-code/autopilot/releases/latest). It fits almost every phone from the last several years; `armeabi-v7a` is for older 32-bit phones.
2. Open it and allow the install.
3. Pick a **recipe**, adjust it and save. Autopilot tells you which permissions that rule needs.

New versions are offered inside the app. See the [changelog](CHANGELOG.md) for what changed.

Android 13 or later may block some permissions as “restricted settings” for apps installed outside the Play Store. Open App info, tap ⋮, choose **Allow restricted settings**, then try again.

## What it does

| Triggers | Actions |
|---|---|
| Time of day, on chosen weekdays | Ringer: ring, vibrate or silent |
| Prayer times, with an offset (calculated offline) | Do Not Disturb on or off |
| Charger plugged in or unplugged | Media and ring volume |
| Battery drops below or reaches a level | Screen brightness |
| Headphones connect or disconnect (wired, USB, Bluetooth) | Flashlight on or off |
| Joining or leaving Wi-Fi, any network or by name | Reminder notification |
| Phone unlocked | Vibrate |
| Battery saver turns on or off | Auto-rotate on or off |
| | Say something out loud |

- **Limits** on any rule: only on certain days, only between certain hours (which may cross midnight).
- **Put things back afterwards**, from 1 minute to 12 hours later.
- **15 recipes** for common setups, ready to adjust.
- **Test now** runs a rule's actions immediately, so you can check it before relying on it.
- **Activity log** shows every run, what caused it, and exactly which action failed and why.
- **Pause everything** for an hour, three hours or until morning, from the app, a home-screen widget or a Quick Settings tile. It resumes by itself.
- **Backup file** for a new phone, and rules shared as text with someone else.
- **Your style**: light and dark themes, accent colours, fonts, text size and reduced motion.
- **Updates itself** from this repository's releases.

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
- **Prayer times** use the standard astronomical method (sun declination and equation of time). The next 120 days are precomputed and refreshed each time the app opens.

## Built with

- React Native 0.88 + Expo SDK 58, TypeScript, Expo Router
- Kotlin Expo module for the engine, alarms, receivers and foreground service
- [Basalt Core](https://github.com/muhammadahmad545-code/basalt-core) for the shared theme, UI kit, settings and updater
- **27 unit tests** for prayer times, rule descriptions, permissions, recipes and backups, and **7 more in Kotlin** for the rule scheduler
- **End-to-end tests** that drive the finished app on an Android emulator before a change counts as passing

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
- On summer nights that never get fully dark, Fajr and Isha are estimates, and mosques may use a different rule.

## Development

```bash
npm install
npm test
npm run typecheck
npm run prebuild
npx expo run:android
```

Pushing a tag `vX.Y.Z` that matches `package.json` builds a signed APK in GitHub Actions and publishes it as a release.

## Part of Basalt

Autopilot belongs to **Basalt**, a family of offline Android apps that share one design and one update system:
[Nearchat](https://github.com/muhammadahmad545-code/nearchat) ·
[Gymdesk](https://github.com/muhammadahmad545-code/gymdesk) ·
[Relay](https://github.com/muhammadahmad545-code/relay) ·
[Notivault](https://github.com/muhammadahmad545-code/notivault) ·
[Scanly](https://github.com/muhammadahmad545-code/scanly) ·
[Clocked](https://github.com/muhammadahmad545-code/clocked) ·
[Plania](https://github.com/muhammadahmad545-code/plania)

## Licence

[MIT](LICENSE)
