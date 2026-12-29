import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

import { Text } from './Text';
import { WidestWord } from './WidestWord';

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

/**
 * A labelled single choice from a few options, shown as a row of buttons. No
 * option gets narrower than its longest word: with large text it moves to
 * another row rather than breaking the word.
 */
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
  // The width of each option's longest word. `reflow` goes by the whole label instead.
  const [wordWidths, setWordWidths] = useState<Partial<Record<T, number>>>({});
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
        style={styles.options}
      >
        {options.map((option) => {
          const selected = option.value === value;
          const word = wordWidths[option.value];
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
                word !== undefined && { minWidth: word + 2 * WORD_ROOM + 2 * BORDER },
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
      {reflow
        ? null
        : options.map((option) => (
            <WidestWord
              key={`${option.value} ${option.label}`}
              words={option.label.split(/\s+/)}
              // The wider of the two weights, so choosing an option does not move it.
              variant="bodyStrong"
              onWidth={(width) =>
                setWordWidths((current) => ({ ...current, [option.value]: width }))
              }
            />
          ))}
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const GAP = 8;
const BORDER = 1.5;
/** The least space between an option's longest word and its border. */
const WORD_ROOM = 6;

const styles = StyleSheet.create({
  field: { gap: 6 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  option: {
    borderWidth: BORDER,
    minHeight: 48,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionEqual: { flex: 1 },
  // Not the `flex` shorthand: on Android and iOS it sets the basis to 0, hiding the label's width.
  optionFit: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 6 },
  optionWrapped: { flexGrow: 1, flexBasis: '30%', paddingHorizontal: 6 },
  optionText: { textAlign: 'center' },
});
