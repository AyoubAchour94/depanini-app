import { StyleSheet, View } from 'react-native';

import { useDirection } from '@/i18n/direction';
import { useTheme } from '@/theme/theme';

/**
 * The arrow of a round back button, mirrored when the layout runs right to left.
 * Drawn, not a "‹": a letter grows with the font size and outgrows the circle.
 */
export function BackArrow() {
  const t = useTheme();
  const direction = useDirection();
  const stroke = [styles.stroke, { backgroundColor: t.color.text }];
  return (
    <View testID="back-arrow" style={[styles.arrow, direction === 'rtl' && styles.mirrored]}>
      <View style={[stroke, styles.upper]} />
      <View style={[stroke, styles.lower]} />
    </View>
  );
}

const styles = StyleSheet.create({
  arrow: { width: 12, height: 20, alignItems: 'center', justifyContent: 'center' },
  // Two bars that meet at the point.
  stroke: { position: 'absolute', width: 13, height: 2.5, borderRadius: 2 },
  upper: { transform: [{ translateY: -4.25 }, { rotate: '-45deg' }] },
  lower: { transform: [{ translateY: 4.25 }, { rotate: '45deg' }] },
  mirrored: { transform: [{ scaleX: -1 }] },
});
