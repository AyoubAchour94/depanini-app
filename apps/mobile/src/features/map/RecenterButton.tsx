import { StyleSheet, View } from 'react-native';

import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { RoundButton } from '@/ui/RoundButton';

import { RECENTER_GAP } from './map-props';

/**
 * The button over the map that shows all markers again after the user moved it.
 * `side` and `bottom` come from `recenterPlace`.
 */
export function RecenterButton({
  side,
  bottom,
  onPress,
}: {
  side: 'start' | 'end';
  bottom: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View testID={`recenter-${side}`} style={[styles.place, { bottom, [side]: RECENTER_GAP }]}>
      <RoundButton accessibilityLabel={t('map:recenter')} onPress={onPress}>
        <TargetIcon />
      </RoundButton>
    </View>
  );
}

/** A sight: a ring, a dot and four ticks. Drawn, so it keeps its size with a large font. */
function TargetIcon() {
  const t = useTheme();
  const fill = { backgroundColor: t.color.text };
  return (
    <View style={styles.icon}>
      <View style={[styles.ring, { borderColor: t.color.text }]} />
      <View style={[styles.dot, fill]} />
      <View style={[styles.tick, styles.vertical, styles.up, fill]} />
      <View style={[styles.tick, styles.vertical, styles.down, fill]} />
      <View style={[styles.tick, styles.horizontal, styles.left, fill]} />
      <View style={[styles.tick, styles.horizontal, styles.right, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute' },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  dot: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },
  tick: { position: 'absolute', borderRadius: 1 },
  vertical: { width: 2, height: 5 },
  horizontal: { width: 5, height: 2 },
  up: { top: 0 },
  down: { bottom: 0 },
  left: { left: 0 },
  right: { right: 0 },
});
