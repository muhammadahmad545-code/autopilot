import { Appear, Button, Card, Chip, EmptyState, Hero, IconButton, Ring, Screen, SectionTitle, TAB_BAR_SPACE, Text, Toggle, UpdateCard, formatRelativeTime, useTheme, useToast, useUpdater } from '@basalt/core';
import { useRouter } from 'expo-router';
import CircleAlert from 'lucide-react-native/icons/circle-exclamation-point';
import KeyRound from 'lucide-react-native/icons/key-round';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Workflow from 'lucide-react-native/icons/workflow';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { TRIGGER_ICONS } from '../../components/icons';
import { describeConditions, requiredPermissions, summarize } from '../../lib/describe';
import { Engine, readPause, saveRules } from '../../lib/engine';
import { PRAYERS, PRAYER_LABELS, prayerTimes } from '../../lib/prayer';
import { UPDATE_SOURCE, locationSetting, methodSetting, rulesSetting, schoolSetting } from '../../lib/settings';
import { useLog } from '../../lib/useLog';
import { countdown, useNow } from '../../lib/useNow';
import { usePermissions } from '../../lib/usePermissions';

export default function Rules() {
  const { colors, spacing, radius } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const updater = useUpdater({ source: UPDATE_SOURCE });
  const [rules] = rulesSetting.use();
  const [pause, setPause] = useState(readPause);
  const [pauseMenu, setPauseMenu] = useState(false);
  const paused = pause.paused;
  // The Quick Settings tile and the widget can pause or resume while this screen is showing (pulling
  // down the shade does not tell the app it lost focus), so check the engine every few seconds too.
  useFocusEffect(
    useCallback(() => {
      setPause(readPause());
      const id = setInterval(() => {
        const next = readPause();
        setPause((prev) => (prev.paused === next.paused && prev.until === next.until ? prev : next));
      }, 3000);
      return () => clearInterval(id);
    }, []),
  );
  // The Quick Settings tile and the widget can pause or resume while the app is in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setPause(readPause());
    });
    return () => sub.remove();
  }, []);
  const [location] = locationSetting.use();
  const [method] = methodSetting.use();
  const [school] = schoolSetting.use();
  const [log] = useLog();
  const [permissions] = usePermissions();

  const missing = useMemo(() => {
    if (!permissions) return 0;
    const needed = new Set(rules.filter((r) => r.enabled).flatMap(requiredPermissions));
    return [...needed].filter((p) => !permissions[p]).length;
  }, [rules, permissions]);

  const today = useMemo(() => {
    const d = new Date(now);
    return prayerTimes(d, location, method, school);
  }, [now, location, method, school]);
  const nextPrayer = PRAYERS.filter((p) => p !== 'sunrise').find((p) => (today[p]?.getTime() ?? 0) > now);
  // After Isha the next prayer is tomorrow's Fajr.
  const tomorrowFajr = useMemo(() => {
    const d = new Date(now);
    return prayerTimes(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), location, method, school).fajr;
  }, [now, location, method, school]);
  const upNext = nextPrayer ? { name: nextPrayer, at: today[nextPrayer] } : { name: 'fajr' as const, at: tomorrowFajr };

  const startOfDay = new Date(now).setHours(0, 0, 0, 0);
  const ranToday = log.filter((e) => e.at >= startOfDay && !e.skipped).length;
  const lastRun = useMemo(() => {
    const map = new Map<string, { at: number; failed: boolean; count: number }>();
    for (const e of log) {
      if (e.skipped) continue;
      const cur = map.get(e.ruleId);
      if (!cur) map.set(e.ruleId, { at: e.at, failed: e.results.some((r) => r.error), count: 1 });
      else cur.count++;
    }
    return map;
  }, [log]);

  const active = rules.filter((r) => r.enabled).length;
  let nextRun: number | null = null;
  try {
    nextRun = paused ? null : Engine.nextAlarm();
  } catch {
    nextRun = null;
  }

  const toggleRule = (id: string, enabled: boolean) => {
    const error = saveRules(rules.map((r) => (r.id === id ? { ...r, enabled } : r)));
    if (error) toast(error, 'danger');
  };

  const apply = (fn: () => void, message: string) => {
    try {
      fn();
      setPause(readPause());
      toast(message, 'success');
    } catch {
      toast('Could not change the engine state.', 'danger');
    }
  };

  const togglePause = () => {
    if (paused) return apply(() => Engine.setPaused(false), 'Autopilot resumed');
    setPauseMenu((open) => !open);
  };

  const pauseFor = (until: number | null, message: string) => {
    setPauseMenu(false);
    apply(() => (until ? Engine.pauseUntil(until) : Engine.setPaused(true)), message);
  };
  // The next 7:00: this morning when it is still before 7 (pausing at 2 a.m.), otherwise tomorrow.
  const nextSeven = () => {
    const d = new Date();
    if (d.getHours() >= 7) d.setDate(d.getDate() + 1);
    d.setHours(7, 0, 0, 0);
    return d.getTime();
  };
  const sevenLabel = new Date(now).getHours() >= 7 ? 'Until 7:00 tomorrow' : 'Until 7:00 this morning';

  return (
    <Screen aurora bottomSpace={TAB_BAR_SPACE}>
      <Hero overline="Basalt" title="Autopilot" right={<IconButton icon={paused ? Play : Pause} label={paused ? 'Resume all rules' : 'Pause all rules'} tone={paused ? 'accent' : 'text'} onPress={togglePause} />} />
      <UpdateCard updater={updater} />

      <Appear index={0}>
        <Card variant="raised" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <Ring progress={rules.length ? active / rules.length : 0} size={112} stroke={12} tone={paused ? 'warning' : 'accent'}>
            <Text variant="display">{active}</Text>
            <Text variant="caption" color="textMuted">
              active
            </Text>
          </Ring>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text variant="heading">{paused ? 'Paused' : active ? 'Running on this phone' : 'No active rules'}</Text>
            <Text variant="caption" color="textMuted">
              {paused ? (pause.until ? `Resumes by itself ${countdown(pause.until - now)}` : 'Nothing runs until you resume.') : nextRun ? `Next scheduled run ${countdown(nextRun - now)}` : 'Event rules wait for their trigger.'}
            </Text>
            <Text variant="caption" color="accent">
              {ranToday} run{ranToday === 1 ? '' : 's'} today
            </Text>
          </View>
        </Card>
      </Appear>

      {pauseMenu ? (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="heading">Pause all rules</Text>
          <Text variant="caption" color="textMuted">
            Nothing runs while paused. Timed pauses end by themselves.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Chip label="For 1 hour" onPress={() => pauseFor(Date.now() + 3_600_000, 'Paused for 1 hour')} />
            <Chip label="For 3 hours" onPress={() => pauseFor(Date.now() + 3 * 3_600_000, 'Paused for 3 hours')} />
            <Chip label={sevenLabel} onPress={() => pauseFor(nextSeven(), `Paused ${sevenLabel.toLowerCase()}`)} />
            <Chip label="Until I resume" onPress={() => pauseFor(null, 'All rules paused')} />
          </View>
        </Card>
      ) : null}

      <Appear index={1}>
        <Card onPress={() => router.push('/settings')} style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="label" color="textMuted">
              Prayer times · {location.name}
            </Text>
            {upNext.at ? (
              <Text variant="label" color="accent">
                {PRAYER_LABELS[upNext.name]} {countdown(upNext.at.getTime() - now)}
              </Text>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {PRAYERS.map((p) => {
              const next = p === nextPrayer;
              return (
                <View key={p} style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: next ? colors.accent : colors.surfaceRaised, minWidth: 74, alignItems: 'center' }}>
                  <Text variant="caption" style={{ color: next ? colors.onAccent : colors.textMuted }}>
                    {PRAYER_LABELS[p]}
                  </Text>
                  <Text variant="bodyStrong" style={{ color: next ? colors.onAccent : colors.text }}>
                    {today[p] ? today[p]!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </Card>
      </Appear>

      {missing > 0 ? (
        <Card onPress={() => router.push('/permissions')} variant="glow" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderColor: colors.warning }}>
          <KeyRound size={20} color={colors.warning} />
          <Text style={{ flex: 1 }}>
            {missing} permission{missing === 1 ? '' : 's'} needed for your rules to work. Tap to fix.
          </Text>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label="New rule" icon={Plus} onPress={() => router.push('/rule/new')} style={{ flex: 1 }} />
        <Button label="Recipes" icon={Sparkles} variant="secondary" onPress={() => router.push('/recipes')} style={{ flex: 1 }} />
      </View>

      <SectionTitle title={`Rules · ${rules.length}`} />
      {rules.length === 0 ? (
        <EmptyState
          icon={Workflow}
          title="No rules yet"
          message="A rule is “when this happens, do that”. Start from a recipe or build your own."
          action={<Button label="Browse recipes" icon={Sparkles} variant="secondary" onPress={() => router.push('/recipes')} />}
        />
      ) : (
        rules.map((rule, i) => {
          const Icon = TRIGGER_ICONS[rule.trigger.type];
          const conditions = describeConditions(rule.conditions);
          const last = lastRun.get(rule.id);
          return (
            <Appear key={rule.id} index={i + 2}>
              <Card onPress={() => router.push({ pathname: '/rule/[id]', params: { id: rule.id } })} accessibilityLabel={`${rule.name}. ${summarize(rule)}`} style={{ gap: spacing.sm, opacity: rule.enabled ? 1 : 0.55 }}>
                <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
                  <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={22} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {rule.name}
                    </Text>
                    <Text variant="caption" color="textMuted" numberOfLines={2}>
                      {summarize(rule)}
                      {conditions ? ` · ${conditions}` : ''}
                    </Text>
                  </View>
                  <Toggle value={rule.enabled} accessibilityLabel={`Enable ${rule.name}`} onChange={(v) => toggleRule(rule.id, v)} />
                </View>
                {last ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    {last.failed ? <CircleAlert size={13} color={colors.danger} /> : null}
                    <Text variant="caption" color={last.failed ? 'danger' : 'textFaint'}>
                      Last ran {formatRelativeTime(last.at).replace(/^Just/, 'just')}
                      {last.failed ? ' · an action failed' : ''} · {last.count} run{last.count === 1 ? '' : 's'} logged
                    </Text>
                  </View>
                ) : null}
              </Card>
            </Appear>
          );
        })
      )}
    </Screen>
  );
}
