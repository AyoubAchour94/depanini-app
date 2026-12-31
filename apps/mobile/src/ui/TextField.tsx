import { Platform, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { useDirection } from '@/i18n/direction';
import { useTheme } from '@/theme/theme';

import { Text } from './Text';

interface TextFieldProps extends TextInputProps {
  label: string;
  /** Validation message shown under the input. */
  error?: string;
}

/** A labelled text input in the app's theme. */
export function TextField({ label, error, style, ...inputProps }: TextFieldProps) {
  const t = useTheme();
  const direction = useDirection();
  // React Native Web gives an input `dir="auto"`, which puts an empty password field's
  // Arabic placeholder on the left. Align it to the start of the layout, like `Text`.
  const align = Platform.OS === 'web' && direction === 'rtl' ? styles.right : undefined;
  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.color.muted}
        style={[
          t.type.body,
          styles.input,
          {
            backgroundColor: t.color.surface2,
            color: t.color.text,
            borderRadius: t.radius.md,
            borderColor: error ? t.color.danger : 'transparent',
          },
          align,
          style,
        ]}
        {...inputProps}
      />
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  right: { textAlign: 'right' },
  input: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1 },
});
