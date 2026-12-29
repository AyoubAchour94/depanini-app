import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';
import { Text } from '@/ui/Text';

import { useTripStrings } from './strings';

const STARS = [1, 2, 3, 4, 5] as const;

/** Five stars; pressing one picks that rating. Each star is a labelled button ("4 stars"). */
export function StarRatingInput({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (stars: number) => void;
  disabled?: boolean;
}) {
  const t = useTripStrings();
  const theme = useTheme();
  return (
    <View accessibilityLabel={t.starsGroup} style={styles.row}>
      {STARS.map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={t.starsLabel(n)}
          accessibilityState={{ selected: n === value, disabled }}
          disabled={disabled}
          style={styles.target}
          onPress={() => onChange(n)}
        >
          <Text
            style={[styles.star, { color: n <= value ? theme.color.warning : theme.color.muted }]}
          >
            {n <= value ? '★' : '☆'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // The stars reach 4px into the padding around them, which keeps five on one row
  // at large text; larger still, the last ones take a second row.
  row: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 22 },
  // A 44px target around the 22px line; the margins leave the layout as it was.
  target: { minWidth: 46, paddingVertical: 11, marginVertical: -11, alignItems: 'center' },
  star: { fontSize: 36 },
});
