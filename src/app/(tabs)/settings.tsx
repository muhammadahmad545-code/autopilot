import { Button, Card, Chip, Hero, ListItem, Screen, SectionTitle, SegmentedControl, TAB_BAR_SPACE, Text, TextField, UpdatesSection, themePreference, toMessage, useTheme, useToast, useUpdater } from '@basalt/core';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import ClipboardPaste from 'lucide-react-native/icons/clipboard-paste';
import ArchiveRestore from 'lucide-react-native/icons/archive-restore';
import HardDriveDownload from 'lucide-react-native/icons/hard-drive-download';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import PanelTop from 'lucide-react-native/icons/panel-top';
import SquareDashed from 'lucide-react-native/icons/layout-dashboard';
import KeyRound from 'lucide-react-native/icons/key-round';
import LocateFixed from 'lucide-react-native/icons/locate-fixed';
import MapPin from 'lucide-react-native/icons/map-pin';
import Share2 from 'lucide-react-native/icons/share-2';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Palette from 'lucide-react-native/icons/palette';
import React, { useMemo, useState } from 'react';
import { Alert, PermissionsAndroid, Share, View } from 'react-native';
import * as Application from 'expo-application';
import { prayerHorizon, saveRules, syncEngine } from '../../lib/engine';
import { backupFileName, exportRules, importRules, makeBackup, mergeRules, readBackup } from '../../lib/transfer';
import Engine from '../../../modules/autopilot-engine';
import { CITIES, METHODS, PRAYERS, PRAYER_LABELS, prayerTimes } from '../../lib/prayer';
import type { CalcMethod } from '../../lib/prayer';
import { UPDATE_SOURCE, locationSetting, methodSetting, onboardedSetting, rulesSetting, schoolSetting } from '../../lib/settings';

const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;

export default function Settings() {
  const { spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [theme] = themePreference.use();
  const [location, setLocation] = locationSetting.use();
  const [method, setMethod] = methodSetting.use();
  const [school, setSchool] = schoolSetting.use();
  const [lat, setLat] = useState(String(location.lat));
  const [lng, setLng] = useState(String(location.lng));
  const updater = useUpdater({ source: UPDATE_SOURCE, auto: false });

  const today = useMemo(() => prayerTimes(new Date(), location, method, school), [location, method, school]);

  const apply = (next: () => void) => {
    next();
    const error = syncEngine();
    if (error) toast(error, 'danger');
  };

  const [rules] = rulesSetting.use();
  const horizon = prayerHorizon(rules);

  const exportAll = async () => {
    if (rules.length === 0) return toast('There are no rules to export.');
    try {
      await Share.share({ message: exportRules(rules), title: 'Autopilot rules' });
    } catch (error) {
      toast(toMessage(error), 'danger');
    }
  };

  const importFromClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const { rules: incoming, skipped } = importRules(text, () => Crypto.randomUUID());
      if (incoming.length === 0) return toast('No usable rules were found in the copied text.', 'danger');
      const error = saveRules([...rules, ...incoming]);
      if (error) return toast(error, 'danger');
      toast(`Imported ${incoming.length} rule${incoming.length === 1 ? '' : 's'}, turned off for you to review${skipped ? ` (${skipped} skipped)` : ''}.`, 'success');
    } catch (error) {
      toast(toMessage(error), 'danger');
    }
  };

  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);

  const saveBackupFile = async () => {
    setBusy('save');
    try {
      const uri = await Engine.pickBackupDestination(backupFileName());
      if (!uri) return;
      await Engine.writeText(uri, makeBackup(rules, { location, method, school }, Application.nativeApplicationVersion ?? ''));
      Alert.alert('Backup saved', `${rules.length} rule${rules.length === 1 ? '' : 's'} and your prayer-time settings are in the file. On a new phone, install Autopilot and use Restore from a backup.`);
    } catch (error) {
      toast(toMessage(error, 'Could not save the backup.'), 'danger');
    } finally {
      setBusy(null);
    }
  };

  const restoreBackupFile = async () => {
    setBusy('restore');
    try {
      const uri = await Engine.pickBackupFile();
      if (!uri) return;
      const back = readBackup(await Engine.readText(uri));
      const when = back.exportedAt > 0 ? new Date(back.exportedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'an unknown date';
      Alert.alert(
        'Restore this backup?',
        `Made ${when}, with ${back.rules.length} rule${back.rules.length === 1 ? '' : 's'}.\n\nRules already on this phone are kept; the others are added with their on/off state. Your location and prayer-time method are replaced by the backup's. Some rules may need permissions granted again on this phone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: () => {
              // Settings first: prayer rules are scheduled from the location and method.
              if (back.settings.location) setLocation(back.settings.location);
              if (back.settings.method) setMethod(back.settings.method);
              if (back.settings.school) setSchool(back.settings.school);
              const { rules: merged, added } = mergeRules(rulesSetting.get(), back.rules);
              const error = saveRules(merged);
              if (error) return toast(error, 'danger');
              const parts = [`${added} rule${added === 1 ? '' : 's'} added`];
              if (back.rules.length - added > 0) parts.push(`${back.rules.length - added} already here`);
              if (back.skipped > 0) parts.push(`${back.skipped} could not be read`);
              Alert.alert('Restore finished', `${parts.join(', ')}. Your prayer-time settings now match the backup.`);
            },
          },
        ],
      );
    } catch (error) {
      toast(toMessage(error, 'Could not open that file.'), 'danger');
    } finally {
      setBusy(null);
    }
  };

  const [locating, setLocating] = useState(false);
  /** Prayer times for exactly where the phone is, without typing coordinates. */
  const locateMe = async () => {
    setLocating(true);
    try {
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION, {
        title: 'Use this phone’s location',
        message: 'Autopilot uses your location once, on this phone, to calculate prayer times. It is not shared.',
        buttonPositive: 'Continue',
      });
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return toast('Without location, pick a city or type coordinates instead.', 'danger');
      const here = await Engine.currentLocation();
      if (!here) return toast('Couldn’t find your location. Turn on Location in quick settings and try again.', 'danger');
      setLat(here.lat.toFixed(4));
      setLng(here.lng.toFixed(4));
      apply(() => setLocation({ name: `My location (${here.lat.toFixed(2)}, ${here.lng.toFixed(2)})`, lat: here.lat, lng: here.lng }));
      toast('Prayer times now follow this phone’s location.', 'success');
    } catch (error) {
      toast(toMessage(error, 'Couldn’t read your location.'), 'danger');
    } finally {
      setLocating(false);
    }
  };

  const saveCoordinates = () => {
    if (!lat.trim() || !lng.trim()) return toast('Enter both latitude and longitude.', 'danger');
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) {
      return toast('Latitude must be −90 to 90 and longitude −180 to 180.', 'danger');
    }
    apply(() => setLocation({ name: `${la.toFixed(3)}, ${ln.toFixed(3)}`, lat: la, lng: ln }));
    toast('Location saved', 'success');
  };

  return (
    <Screen aurora bottomSpace={TAB_BAR_SPACE}>
      <Hero overline="Autopilot" title="Settings" />

      <SectionTitle title="Prayer times" />
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <MapPin size={18} />
          <Text variant="bodyStrong">{location.name}</Text>
        </View>
        <Button label="Use this phone’s location" icon={LocateFixed} variant="secondary" loading={locating} onPress={() => void locateMe()} />
        <Text variant="caption" color="textMuted">
          Or pick a city, or type coordinates below.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {CITIES.map((city) => (
            <Chip
              key={city.name}
              label={city.name}
              selected={city.name === location.name}
              onPress={() => {
                setLat(String(city.lat));
                setLng(String(city.lng));
                apply(() => setLocation(city));
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <TextField label="Latitude" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Longitude" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
          </View>
        </View>
        <Button label="Use these coordinates" variant="secondary" onPress={saveCoordinates} />
        <Text variant="label" color="textMuted">
          Calculation method
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {(Object.keys(METHODS) as CalcMethod[]).map((m) => (
            <Chip key={m} label={METHODS[m].label} selected={m === method} onPress={() => apply(() => setMethod(m))} />
          ))}
        </View>
        <Text variant="label" color="textMuted">
          Asr
        </Text>
        <SegmentedControl
          options={[
            { value: 'hanafi', label: 'Hanafi' },
            { value: 'standard', label: 'Standard' },
          ]}
          value={school}
          onChange={(s) => apply(() => setSchool(s))}
        />
        {horizon ? (
          <Text variant="caption" color="textFaint">
            Prayer rules are scheduled until {new Date(horizon).toLocaleDateString()}. Opening Autopilot extends this by four months.
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {PRAYERS.map((p) => (
            <View key={p} style={{ minWidth: '30%', gap: 2 }}>
              <Text variant="caption" color="textMuted">
                {PRAYER_LABELS[p]}
              </Text>
              <Text variant="bodyStrong">{today[p] ? today[p]!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionTitle title="Backup and share" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem
          title="Back up to a file"
          subtitle={busy === 'save' ? 'Saving…' : 'Every rule (on or off) and your prayer-time settings, for a new phone or safekeeping. Save it to Downloads, Drive or anywhere.'}
          icon={HardDriveDownload}
          chevron
          onPress={busy ? undefined : () => void saveBackupFile()}
        />
        <ListItem
          title="Restore from a backup"
          subtitle={busy === 'restore' ? 'Restoring…' : 'Bring back rules and settings from an Autopilot backup file'}
          icon={ArchiveRestore}
          chevron
          onPress={busy ? undefined : () => void restoreBackupFile()}
        />
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="caption" color="textMuted">
          Or share rules as text with someone else. To import, copy that text and tap Import. Imported rules start turned off so you can review them.
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Share rules" icon={Share2} variant="secondary" onPress={() => void exportAll()} style={{ flex: 1 }} />
          <Button label="Import" icon={ClipboardPaste} variant="secondary" onPress={() => void importFromClipboard()} style={{ flex: 1 }} />
        </View>
      </Card>

      <SectionTitle title="Quick access" />
      <Card style={{ paddingVertical: 4 }}>
        <ListItem title="Home-screen widget" subtitle="Long-press your home screen → Widgets → Autopilot. Shows what runs next, with a Pause/Resume button." icon={SquareDashed} />
        <ListItem title="Quick Settings tile" subtitle="Pull down the shade twice, tap the pencil and add “Autopilot”. Tap it to pause for an hour or resume." icon={PanelTop} />
        <ListItem title="Shortcuts on the app icon" subtitle="Long-press Autopilot’s icon for New rule and Recipes." icon={LayoutGrid} />
      </Card>

      <SectionTitle title="Appearance" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem title="Appearance" subtitle={`${THEME_LABEL[theme]} theme · colour, font, text size, layout and motion`} icon={Palette} chevron onPress={() => router.push('/appearance')} />
      </Card>

      <SectionTitle title="Updates" />
      <UpdatesSection updater={updater} />

      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem title="Permissions" subtitle="See what each rule needs" icon={KeyRound} chevron onPress={() => router.push('/permissions')} />
        <ListItem title="Private by design" subtitle="Rules, logs and your location never leave the phone. The only network request is the update check." icon={ShieldCheck} iconTone="success" />
        <ListItem title="Show the introduction again" icon={Sparkles} chevron onPress={() => onboardedSetting.set(false)} />
      </Card>
    </Screen>
  );
}
