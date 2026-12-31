import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';

import { wordsOf } from './lineBreaks';
import { Text } from './Text';
import { WidestWord } from './WidestWord';

/** Where `value` sits between `min` and `max`, from 0 to 1 (0 when the range is empty). */
export function rangeFraction(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

interface RangeBarProps {
  value: number;
  min: number;
  max: number;
  /** The suggested value, marked on the bar. */
  suggested?: number;
  /** What the bar shows at each end and reads aloud ("65 TND"). */
  format: (value: number) => string;
  /** Centered under the bar. */
  hint?: string;
}

const THUMB = 24;
const TRACK = 6;
const TICK = 14;

/**
 * Where the fare sits in the range drivers may be offered: the filled part
 * ends at the thumb, a tick marks the suggested value, the ends are labelled.
 * Display only; the stepper changes the value.
 */
export function RangeBar({ value, min, max, suggested, format, hint }: RangeBarProps) {
  const { t: tr } = useTranslation();
  const t = useTheme();
  const at = rangeFraction(value, min, max);
  // The hint needs room for its longest word; where the amounts leave less, the last one moves down.
  const [hintWord, setHintWord] = useState(0);
  return (
    <View style={styles.wrap}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={tr('common:rangeLabel', {
          value: format(value),
          min: format(min),
          max: format(max),
        })}
        accessibilityValue={{ min, max, now: value }}
        style={styles.bar}
      >
        <View
          style={[styles.track, { backgroundColor: t.color.track, borderRadius: t.radius.full }]}
        >
          <View
            style={{
              width: `${at * 100}%`,
              height: TRACK,
              backgroundColor: t.color.brandAccent,
              borderRadius: t.radius.full,
            }}
          />
        </View>
        {suggested !== undefined ? (
          <View
            testID="range-suggested"
            style={[
              styles.tick,
              {
                start: `${rangeFraction(suggested, min, max) * 100}%`,
                backgroundColor: t.color.muted,
              },
            ]}
          />
        ) : null}
        <View
          testID="range-thumb"
          style={[
            styles.thumb,
            {
              start: `${at * 100}%`,
              backgroundColor: t.color.surface,
              borderColor: t.color.brandAccent,
              boxShadow: t.shadow.float,
            },
          ]}
        />
      </View>
      <View style={styles.labels}>
        <Text variant="caption" tone="muted" style={styles.end}>
          {format(min)}
        </Text>
        {hint ? (
          <Text variant="caption" tone="muted" style={[styles.hint, { minWidth: hintWord }]}>
            {hint}
          </Text>
        ) : null}
        <Text variant="caption" tone="muted" style={[styles.end, styles.last]}>
          {format(max)}
        </Text>
      </View>
      {hint ? <WidestWord words={wordsOf(hint)} variant="caption" onWidth={setHintWord} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  // The thumb is centered on its position, so the bar keeps half a thumb of margin to stay inside.
  bar: { height: THUMB, justifyContent: 'center', marginHorizontal: THUMB / 2 },
  track: { height: TRACK, overflow: 'hidden' },
  tick: { position: 'absolute', width: 2, height: TICK, marginStart: -1, top: (THUMB - TICK) / 2 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    marginStart: -THUMB / 2,
  },
  labels: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  // The amounts keep their line; the hint between them takes more lines.
  end: { flexShrink: 0, maxWidth: '100%' },
  last: { marginStart: 'auto' },
  hint: { flexGrow: 1, flexShrink: 1, flexBasis: 0, textAlign: 'center' },
});
