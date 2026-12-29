import { ActivityIndicator, Image, Pressable, StyleSheet } from 'react-native';

import google from '../../assets/images/google-g.png';
import { useTheme } from '@/theme/theme';
import { GOOGLE_BUTTON } from '@/theme/tokens';

import { Text } from './Text';

interface GoogleButtonProps {
  /** "Continue with Google", translated. Google allows no other kind of wording. */
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/**
 * Google's sign-in button at the size of the app's other buttons. The logo (rendered
 * from Google's own asset), colours and logo spacing follow
 * https://developers.google.com/identity/branding-guidelines. The logo stays at the
 * start of the text, so on the right in Arabic.
 */
export function GoogleButton({ title, onPress, loading, disabled }: GoogleButtonProps) {
  const t = useTheme();
  const colors = GOOGLE_BUTTON[t.scheme];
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
          backgroundColor: colors.fill,
          borderColor: colors.stroke,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <>
          <Image source={google} style={styles.logo} accessible={false} />
          <Text
            variant="button"
            style={[styles.title, { color: colors.text, fontFamily: t.fontFamily.medium }]}
          >
            {title}
          </Text>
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
    gap: 10,
    minHeight: 56,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  logo: { width: 20, height: 20 },
  title: { flexShrink: 1 },
});
