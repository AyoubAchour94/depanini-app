import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

import { Text } from './Text';

interface ChoiceFieldProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** Validation message shown under the choices. */
  error?: string;
  /** Wrap onto several rows instead of one (for many options). */
  wrap?: boolean;
  /**
   * One row of equal widths while every label fits its share; a label that does
   * not (large system text) moves options onto more rows instead of breaking a word.
   */
  reflow?: boolean;
}

/** A labelled single choice from a few options, shown as a row of buttons. */
export function ChoiceField<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
  wrap,
  reflow,
}: ChoiceFieldProps<T>) {
  const t = useTheme();
  const [rowWidth, setRowWidth] = useState(0);
  // As a minimum width it keeps the shares equal, and lets the layout see a label that needs more.
  const share =
    reflow && rowWidth
      ? Math.floor((rowWidth - GAP * (options.length - 1)) / options.length)
      : undefined;
  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        onLayout={reflow ? (e) => setRowWidth(e.nativeEvent.layout.width) : undefined}
        style={[styles.options, (wrap || reflow) && styles.wrap]}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.option,
                share === undefined ? styles.optionEqual : [styles.optionFit, { minWidth: share }],
                wrap && styles.optionWrapped,
                {
                  borderRadius: t.radius.md,
                  backgroundColor: selected ? t.color.brandTint : t.color.surface2,
                  borderColor: error
                    ? t.color.danger
                    : selected
                      ? t.color.brandAccent
                      : 'transparent',
                },
              ]}
            >
              <Text variant={selected ? 'bodyStrong' : 'body'} style={styles.optionText}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const GAP = 8;

const styles = StyleSheet.create({
  field: { gap: 6 },
  options: { flexDirection: 'row', gap: GAP },
  wrap: { flexWrap: 'wrap' },
  option: {
    borderWidth: 1.5,
    minHeight: 48,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionEqual: { flex: 1 },
  // Not the `flex` shorthand: on Android and iOS it sets the basis to 0, hiding the label's width.
  optionFit: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  optionWrapped: { flexGrow: 1, flexBasis: '30%', paddingHorizontal: 6 },
  optionText: { textAlign: 'center' },
});
