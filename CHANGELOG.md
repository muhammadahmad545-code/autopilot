# Changelog

The main changes in each version of Autopilot, newest first. Signed APKs are on the [releases page](https://github.com/muhammadahmad545-code/autopilot/releases).

## 1.7.1

- **The next run is always a real one:** a rule limited to certain days or hours no longer shows a "next run" it would skip, and no longer fills Activity with "skipped" lines.
- **Fajr and Isha in northern summers:** in places such as London, where summer nights never get fully dark, both prayers now have a time (the usual angle-based rule) instead of being left out of *Every prayer*.
- **Offsets past midnight are kept:** a rule such as "2 h after Isha" is no longer lost when you open the app after midnight.
- **Nothing lost when you open the app:** a rule whose alarm is running a little late now runs when Autopilot opens, instead of being replaced by its next time.
- **Battery rules catch the first drop:** a rule saved while the battery is exactly at its level now runs on the next change, and changing a rule's level no longer runs it straight away.
- **Damaged shared rules can't break the app:** every field of an imported rule or backup is checked, and anything unreadable is skipped.
- **Wi-Fi rules and VPNs:** with a VPN on, starting Autopilot no longer counts as joining Wi-Fi.
- **Volumes round properly:** a small percentage no longer means mute.
- After Isha, the Rules screen shows how long until tomorrow's Fajr.
- Scrolled content no longer shows through behind the clock, and other apps can no longer press the widget's Pause button.

## 1.7

- **Any battery level:** "when the battery drops below 83%" now works: pick any level from 1 to 100%. Tap − or +, hold to go faster, or tap the number and type it. Quick picks (10, 15, 20, 30, 50, 80, 85, 90%) are one tap away. Volumes, brightness, times (any minute, not only every 5) and prayer offsets also take any value.
- **Put things back afterwards:** one rule can now silence the phone 5 minutes before Maghrib and put it back 30 minutes later. Turn on *Put things back afterwards* and choose when (1 minute to 12 hours). Autopilot remembers the ringer, Do Not Disturb, volumes, brightness, rotation and flashlight from just before the rule ran and restores them on time, even if the app is closed or the phone restarts. If you change one of them yourself in the meantime, your change is kept. The rule reads "5 min before Maghrib → Silent for 30 min, then back to how it was".
- **Every prayer in one rule:** choose *Every prayer* for Fajr, Dhuhr, Asr, Maghrib and Isha together. New recipe: *Silent for every prayer*. *Silent for Maghrib* and *Silent for Jumu'ah* now put the ringer back by themselves.
- **Prayer times for where you are:** Settings → *Use this phone's location*, instead of typing coordinates.
- **Safer editing:** leaving a rule with unsaved changes asks first; a setting such as Ringer mode can be added only once per rule; the battery trigger explains when it runs if the battery is already past the level.
- Pausing "until 7:00" at night now means this morning, not tomorrow.

## 1.6

- **Backup to a file for a new phone:** Settings → *Back up to a file* saves every rule (with its on/off state) and your prayer-time settings through Android's "Save to" screen. On the new phone, *Restore from a backup* brings them back. Rules already on the phone are kept, so restoring twice adds nothing; every rule in the file is checked before it is used. Sharing rules as text with someone else still works (*Share rules* / *Import*); those rules start turned off for review.
- **Updates keep going in the background:** after you tap Update you can leave the app or let the phone sleep; the download continues (progress is in the notification shade) and a notification says when it is ready to install. Opening the app picks it up where it is.
- **Clearer Updates section:** Settings → Updates shows *Check for updates* with your version and the app's size, and a Check button. Release notes are tidied and hidden while downloading.
- **Fix:** pausing or resuming from the Quick Settings tile while Autopilot is open now updates the Rules screen within a few seconds (before, it showed the old status until you left the app).

## 1.4

- **Appearance, your way:** Settings → Appearance. Pick the theme (system, light, dark), an accent from 12 presets or any colour with the colour picker, a background tone (neutral, warm, cool, tinted or pure black), the font (Inter, Manrope, Space Grotesk, Lora or the system font), text size and bold text, density, corner shape, depth (flat, soft shadows or glass), the navigation bar style and animations.
- **Live preview:** the Appearance screen redraws itself with your choices before you press Apply, and Reset to default is one tap away. Custom colours are adjusted just enough to stay readable in both themes.
- **Calmer motion when you want it:** reduced motion (or Android's Remove animations) turns sliding, scaling and springs into simple fades.

## 1.3

- **A real logo:** an aircraft attitude indicator, the instrument an autopilot flies by.
- **Home-screen widget:** shows how many rules are on and what runs next, with a one-tap Pause/Resume.
- **Quick Settings tile:** on while rules run; tap to pause for an hour, tap again to resume.
- **Shortcuts on the app icon:** long-press for *New rule* and *Recipes*.
- **New trigger:** battery saver turns on or off.
- **New action:** say something out loud with the phone's text-to-speech voice.
- **Two new recipes:** *Battery saver helper* and *Say “unplug”*.
- **1.3.1:** a battery saver change runs its rules once (Android can announce the same change several times).

## 1.2

- **Calmer, cleaner design:** plain surfaces, a docked tab bar, clear type and no distracting motion.
- **Pause for a while:** pause every rule for 1 hour, 3 hours or until 7:00 tomorrow; it resumes by itself.
- **Tested end to end on every build:** an Android emulator runs the app like a user before any release.

## 1.1

- **Redesigned** with tab navigation (Rules, Activity, Recipes, Settings), a status ring, today's prayer times with a countdown, and when each rule last ran.
- **No more silent misses.** Late alarms (doze) run late instead of never; rules missed while the phone was off are logged as missed; rules and alarms are restored before the first unlock after a reboot (direct boot).
- **Battery rules fire once per crossing**, then wait for the level to move 3% back before re-arming.
- **Wi-Fi rules** read the network name from the connection itself and ignore brief drops (45-second debounce).
- **New:** “phone unlocked” trigger, vibrate and auto-rotate actions, three new recipes, duplicate a rule, export and import rules as text.
- **Correct permissions:** ringer and ring-volume changes now ask for Do Not Disturb access, as Android requires; location-services status is checked for Wi-Fi names.
