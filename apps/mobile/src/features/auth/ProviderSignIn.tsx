import { useMutation } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { googleErrorMessage } from '@/auth/errors';
import { signInWithGoogle } from '@/auth/firebase-auth';
import { isGoogleSignInAvailable } from '@/auth/google';
import { TermsConsent } from '@/features/legal/LegalLinks';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { GoogleButton } from '@/ui/GoogleButton';
import { Text } from '@/ui/Text';

import { Notice } from './AuthLayout';

interface ProviderSignInProps {
  /** An email sign-in is running. */
  disabled?: boolean;
  /** Any of these buttons can create an account, so a screen that doesn't show the terms asks for them here. */
  showTerms?: boolean;
}

/**
 * The other ways to sign in, under the email form of the sign-in and sign-up
 * screens. Nothing when none is available. Sign in with Apple (#10) goes next
 * to the Google button.
 */
export function ProviderSignIn({ disabled, showTerms }: ProviderSignInProps) {
  const { t: tr } = useTranslation();
  const t = useTheme();
  // On success the auth listener flips the session and the router leaves the screen.
  const google = useMutation({
    mutationFn: signInWithGoogle,
    // Offline, fail with a message instead of waiting for the network.
    networkMode: 'always',
  });
  if (!isGoogleSignInAvailable()) return null;

  const line = [styles.line, { backgroundColor: t.color.track }];
  return (
    <View style={{ gap: t.space[4] }}>
      <View style={[styles.or, { gap: t.space[3] }]}>
        <View style={line} />
        <Text variant="label" tone="muted">
          {tr('auth:or')}
        </Text>
        <View style={line} />
      </View>
      {google.isError ? <Notice tone="danger" text={googleErrorMessage(google.error)} /> : null}
      <GoogleButton
        title={tr('auth:continueWithGoogle')}
        onPress={() => google.mutate()}
        loading={google.isPending}
        disabled={disabled}
      />
      {showTerms ? <TermsConsent /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center' },
  line: { flex: 1, height: 1 },
});
