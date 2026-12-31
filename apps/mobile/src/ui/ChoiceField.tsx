import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme';

import { wordsOf } from './lineBreaks';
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
   * One row of equal widths while every label fits its share with room beside it.
   * Then widths follow the labels, and with large system text options move onto
   * more rows instead of breaking a word.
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
  // The width of what each option must not break: its longest word, or with `reflow` its label.
  const [widths, setWidths] = useState<Partial<Record<T, number>>>({});
  // As a minimum width it keeps the shares equal, and lets the layout see a label that needs more.
  const share =
    reflow && rowWidth
      ? Math.floor((rowWidth - GAP * (options.length - 1)) / options.length)
      : undefined;
  // Once a label needs more than its share the options move onto rows sized by their
  // labels, which then get some padding. Not before: a label may fill its share exactly.
  const reflowed =
    share !== undefined &&
    options.some((option) => (widths[option.value] ?? 0) + 2 * BORDER > share + 1);
  // Every label fits its share, but one would all but touch its sides.
  const tight =
    share !== undefined &&
    !reflowed &&
    options.some((option) => (widths[option.value] ?? 0) + 2 * (LABEL_ROOM + BORDER) > share);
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
          const word = reflow ? undefined : widths[option.value];
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.option,
                share === undefined
                  ? styles.optionEqual
                  : [styles.optionFit, !tight && { minWidth: share }],
                tight && styles.optionTight,
                reflowed && styles.optionReflowed,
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
      {options.map((option) => {
        // `reflow` asks whether the label fits as it is drawn now. A word's minimum takes the
        // wider weight, so that choosing an option does not move it.
        const variant = reflow && option.value !== value ? 'body' : 'bodyStrong';
        return (
          <WidestWord
            key={`${option.value} ${option.label} ${variant}`}
            words={reflow ? [option.label] : wordsOf(option.label)}
            variant={variant}
            onWidth={(width) => setWidths((current) => ({ ...current, [option.value]: width }))}
          />
        );
      })}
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
/** The same for a whole label in a `reflow` row. */
const LABEL_ROOM = 4;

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
  optionFit: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  optionTight: { paddingHorizontal: LABEL_ROOM },
  optionReflowed: { paddingHorizontal: 6 },
  optionWrapped: { flexGrow: 1, flexBasis: '30%', paddingHorizontal: 6 },
  optionText: { textAlign: 'center' },
});
