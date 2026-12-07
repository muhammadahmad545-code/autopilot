import { Pressable, Text, useTheme } from '@basalt/core';
import Minus from 'lucide-react-native/icons/minus';
import Plus from 'lucide-react-native/icons/plus';
import React, { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
  label: string;
  wrap?: boolean;
  /** Tap the number to type any value (default on). */
  typeable?: boolean;
}

/**
 * − value + with any value reachable: tap ± for one step, hold to run faster, or tap the number and
 * type it (e.g. 83% instead of only 80 or 85).
 */
export function Stepper({ value, onChange, min, max, step = 1, format = String, label, wrap = false, typeable = true }: StepperProps) {
  const { colors, radius, spacing, typography } = useTheme();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const latest = useRef(value);
  latest.current = value;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clamp = (n: number) => {
    if (wrap) {
      const span = max - min + 1;
      return ((((n - min) % span) + span) % span) + min;
    }
    return Math.min(max, Math.max(min, n));
  };
  const move = (delta: number) => {
    const next = clamp(latest.current + delta);
    latest.current = next;
    onChange(next);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  // Holding a button repeats, slowly at first and then faster.
  const hold = (delta: number) => {
    let count = 0;
    const tick = () => {
      count++;
      move(delta * (count > 20 ? 5 : 1));
      timer.current = setTimeout(tick, count > 6 ? 60 : 140);
    };
    timer.current = setTimeout(tick, 350);
  };
  useEffect(() => stop, []);

  const commit = () => {
    setEditing(false);
    const n = parseInt(text.replace(/[^0-9-]/g, ''), 10);
    if (Number.isFinite(n)) onChange(clamp(n));
  };

  const button = (Icon: typeof Plus, delta: number, name: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} ${label}`}
      accessibilityHint="Hold to change faster"
      haptic
      hitSlop={6}
      onPress={() => move(delta)}
      onLongPress={() => hold(delta)}
      delayLongPress={300}
      onPressOut={stop}
      style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon size={18} color={colors.text} />
    </Pressable>
  );
  return (
    <View accessibilityLabel={`${label}: ${format(value)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      {button(Minus, -step, 'Decrease')}
      {editing ? (
        <TextInput
          autoFocus
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType="number-pad"
          returnKeyType="done"
          selectTextOnFocus
          accessibilityLabel={`Type ${label}`}
          style={[typography.heading, { minWidth: 72, textAlign: 'center', color: colors.text, borderBottomWidth: 2, borderBottomColor: colors.accent, paddingVertical: 4 }]}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${format(value)}. Tap to type a value`}
          disabled={!typeable}
          onPress={() => {
            setText(String(value));
            setEditing(true);
          }}
          style={{ minWidth: 72, alignItems: 'center', paddingVertical: 6, borderRadius: radius.sm }}
        >
          <Text variant="heading" align="center" style={{ fontVariant: ['tabular-nums'], textDecorationLine: typeable ? 'underline' : 'none', textDecorationStyle: 'dotted', textDecorationColor: colors.textFaint }}>
            {format(value)}
          </Text>
        </Pressable>
      )}
      {button(Plus, step, 'Increase')}
    </View>
  );
}

/** Hour and minute steppers for a time of day stored as minutes since midnight. Any minute can be set. */
export function TimeField({ minutes, onChange, label }: { minutes: number; onChange: (m: number) => void; label: string }) {
  const { spacing } = useTheme();
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'center' }}>
      <Stepper label={`${label} hour`} value={hour} min={0} max={23} wrap format={(v) => String(v).padStart(2, '0')} onChange={(h) => onChange(h * 60 + minute)} />
      <Text variant="heading">:</Text>
      <Stepper label={`${label} minute`} value={minute} min={0} max={59} wrap format={(v) => String(v).padStart(2, '0')} onChange={(m) => onChange(hour * 60 + m)} />
    </View>
  );
}
