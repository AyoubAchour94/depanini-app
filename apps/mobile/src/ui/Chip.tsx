import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** `radio` when the chip is one of an exclusive set, `checkbox` when one of several that may be picked; `none` when it only states something ("Cash") and cannot be pressed. */
  role?: 'button' | 'radio' | 'checkbox' | 'none';
  /** A small leading icon or glyph. */
  icon?: ReactNode;
  disabled?: boolean;
  accessibilityLabel?: string;
}

/**
 * A selectable pill: outlined, filled with the brand tint when selected. Drawn
 * 36px high inside a 44px target; a long label takes more lines.
 */
export function Chip({
  label,
  selected = false,
  onPress,
  role = 'button',
  icon,
  disabled,
  accessibilityLabel,
}: ChipProps) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole={role === 'none' ? undefined : role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        role === 'radio' || role === 'checkbox'
          ? { checked: selected, disabled }
          : { selected, disabled }
      }
      onPress={onPress}
      disabled={disabled}
      style={styles.target}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.chip,
            {
              borderRadius: t.radius.full,
              borderColor: selected ? t.color.brandAccent : t.color.line,
              backgroundColor: selected ? t.color.brandTint : 'transparent',
              opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
            },
          ]}
        >
          {icon ? <View>{icon}</View> : null}
          <Text variant={selected ? 'label' : 'caption'} style={styles.label}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The margins give back what the padding adds, so layout is that of the 36px chip.
  target: { paddingVertical: 4, marginVertical: -4, maxWidth: '100%' },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  label: { fontSize: 14, flexShrink: 1, textAlign: 'center' },
});
