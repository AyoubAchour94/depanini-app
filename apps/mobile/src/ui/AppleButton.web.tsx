import { ActivityIndicator, Image, Pressable, StyleSheet, Text } from 'react-native';

import blackLogo from '../../assets/images/apple-logo-black-on-white.png';
import whiteLogo from '../../assets/images/apple-logo-white-on-black.png';
import { useTheme } from '@/theme/theme';

import type { AppleButtonProps } from './AppleButton';

const HEIGHT = 56;

/**
 * Web stand-in for Apple's button (Auth emulator only). It follows the rules for custom buttons in
 * https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple: Apple's logo
 * file at the button's height, only black and white, the system font at 43% of the height.
 */
export function AppleButton({ title, onPress, loading, disabled }: AppleButtonProps) {
  const t = useTheme();
  const dark = t.scheme === 'dark';
  const color = dark ? '#000000' : '#FFFFFF';
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: t.radius.lg,
          backgroundColor: dark ? '#FFFFFF' : '#000000',
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          <Image source={dark ? blackLogo : whiteLogo} style={styles.logo} accessible={false} />
          <Text style={[styles.title, { color }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    // A minimum: a long or enlarged title takes more lines and the button grows.
    minHeight: HEIGHT,
    // Keeps the logo off the edge when the title fills the button.
    paddingStart: 8,
    // Apple's minimum free space after the title.
    paddingEnd: '8%',
    overflow: 'hidden',
  },
  // The logo file has its own white space; some of it overlaps so that Arabic fits a small phone.
  logo: { width: HEIGHT, height: HEIGHT, marginStart: -16, marginEnd: -12 },
  title: {
    flexShrink: 1,
    // On the title: the logo is already as tall as the button.
    marginVertical: 6,
    textAlign: 'center',
    fontFamily: 'system-ui',
    fontSize: Math.round(HEIGHT * 0.43),
  },
});
