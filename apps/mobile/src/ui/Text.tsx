import { Children, type ReactNode } from 'react';
import { Platform, Text as RNText, type TextProps as RNTextProps, StyleSheet } from 'react-native';

import { useDirection } from '@/i18n/direction';
import { useTheme } from '@/theme/theme';
import type { Colors, TypeVariant } from '@/theme/tokens';

import { keepTogether, oneBox, splitUnits } from './lineBreaks';

export interface TextProps extends RNTextProps {
  /** A step of the type scale (`t.type`). */
  variant?: TypeVariant;
  /** A text colour from the theme. */
  tone?: 'text' | 'muted' | 'brand' | 'onBrand' | 'success' | 'warning' | 'danger';
}

const toneColor: Record<NonNullable<TextProps['tone']>, keyof Colors> = {
  text: 'text',
  muted: 'muted',
  brand: 'brandText',
  onBrand: 'onBrand',
  success: 'successText',
  warning: 'warning',
  danger: 'danger',
};

/** `children` with the units of its strings (see `lineBreaks`) kept on one line. */
function held(children: ReactNode): ReactNode {
  if (Array.isArray(children)) return Children.map(children, held);
  if (typeof children !== 'string') return children;
  if (Platform.OS !== 'web') return keepTogether(children);
  const parts = splitUnits(children);
  if (parts.length === 1) return children;
  return parts.map((part, i) =>
    i % 2 ? (
      <RNText key={i} style={oneBox}>
        {part}
      </RNText>
    ) : (
      part
    ),
  );
}

/**
 * Themed text: Inter (IBM Plex Sans Arabic in Arabic) at a step of the type scale, in a
 * colour from the theme. A price is never split from its currency.
 */
export function Text({ variant = 'body', tone = 'text', style, children, ...props }: TextProps) {
  const t = useTheme();
  const direction = useDirection();
  // React Native Web aligns each text by its own first letter, so a Latin address or a
  // phone number in an Arabic screen would sit on the left. Align it to the start of the
  // layout, the right; its letters keep their own order ("+216 22 333 444" stays as is).
  const align = Platform.OS === 'web' && direction === 'rtl' ? styles.right : undefined;
  return (
    <RNText
      {...props}
      style={[t.type[variant], align, { color: t.color[toneColor[tone]] as string }, style]}
    >
      {held(children)}
    </RNText>
  );
}

const styles = StyleSheet.create({ right: { textAlign: 'right' } });
