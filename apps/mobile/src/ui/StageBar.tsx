import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

import { wordsOf } from './lineBreaks';
import { Text } from './Text';
import { WidestWord } from './WidestWord';

interface StageBarProps {
  /** Stage labels in order: ["Heading", "Arrived", "Loaded", "Done"]. */
  stages: readonly string[];
  /** Index of the current stage. Earlier stages are full. */
  current: number;
  /** How far through the current stage, 0 to 1. Default: the stage is just reached (empty). */
  progress?: number;
  /** A small line under each label, e.g. the time the stage was reached. */
  captions?: readonly string[];
}

/**
 * A segmented progress bar with a label under each segment. With large text the
 * segments move onto more rows rather than breaking a label's word.
 */
export function StageBar({ stages, current, progress = 0, captions }: StageBarProps) {
  const t = useTheme();
  const [rowWidth, setRowWidth] = useState(0);
  const [wordWidth, setWordWidth] = useState(0);
  const share = (perRow: number) => Math.floor((rowWidth - GAP * (perRow - 1)) / perRow);
  // All in one row, else half of them, else two, else one.
  const perRow =
    [stages.length, Math.ceil(stages.length / 2), 2].find((n) => wordWidth <= share(n)) ?? 1;
  const size = !rowWidth || perRow === stages.length ? styles.equal : { width: share(perRow) };
  return (
    <View
      onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={stages[current]}
      accessibilityValue={{ min: 0, max: stages.length, now: current }}
      style={styles.row}
    >
      {stages.map((stage, i) => {
        const fill = i < current ? 1 : i === current ? Math.min(Math.max(progress, 0), 1) : 0;
        return (
          <View key={stage} testID="stage" style={size}>
            <View style={[styles.track, { backgroundColor: t.color.track }]}>
              <View
                style={{ width: `${fill * 100}%`, height: 5, backgroundColor: t.color.brandAccent }}
              />
            </View>
            <Text
              variant="micro"
              tone={i <= current ? 'text' : 'muted'}
              style={[styles.label, i !== current && { fontFamily: t.fontFamily.medium }]}
            >
              {stage}
            </Text>
            {captions ? (
              <Text variant="micro" tone="muted" style={styles.caption}>
                {captions[i]}
              </Text>
            ) : null}
          </View>
        );
      })}
      <WidestWord
        words={stages.flatMap((stage) => wordsOf(stage))}
        variant="micro"
        onWidth={setWordWidth}
      />
    </View>
  );
}

const GAP = 6;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 10 },
  equal: { flex: 1 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  label: { marginTop: 6 },
  caption: { marginTop: 2, fontVariant: ['tabular-nums'] },
});
