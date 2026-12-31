import { StyleSheet, View } from 'react-native';

import { isAppleSignInAvailable } from '@/auth/apple';
import type { ProviderName } from '@/auth/auth-user';
import { providerErrorMessage } from '@/auth/errors';
import { signInWithApple, signInWithGoogle } from '@/auth/firebase-auth';
import { isGoogleSignInAvailable } from '@/auth/google';
import { useSignIn } from '@/auth/useSignIn';
import { TermsConsent } from '@/features/legal/LegalLinks';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { AppleButton } from '@/ui/AppleButton';
import { GoogleButton } from '@/ui/GoogleButton';
import { Text } from '@/ui/Text';

import { Notice } from './AuthLayout';

interface ProviderSignInProps {
  /** Any of these buttons can create an account, so a screen that doesn't show the terms asks for them here. */
  showTerms?: boolean;
}

/**
 * The other ways to sign in, under the email form of the sign-in and sign-up
 * screens. Nothing when none is available. Apple comes first and is as large as
 * Google: Apple asks for at least the same prominence.
 */
export function ProviderSignIn({ showTerms }: ProviderSignInProps) {
  const { t: tr } = useTranslation();
  const t = useTheme();
  const provider = useSignIn((name: ProviderName) =>
    name === 'apple' ? signInWithApple() : signInWithGoogle(),
  );
  const apple = isAppleSignInAvailable();
  const google = isGoogleSignInAvailable();
  if (!apple && !google) return null;

  const button = (name: ProviderName) => ({
    onPress: () => provider.start(name),
    loading: provider.isPending && provider.method === name,
    disabled: provider.busy,
  });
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
      {provider.error && provider.method ? (
        <Notice
          tone="danger"
          text={providerErrorMessage(provider.method, provider.error)}
          attempt={provider.submittedAt}
        />
      ) : null}
      {apple ? <AppleButton title={tr('auth:continueWithApple')} {...button('apple')} /> : null}
      {google ? <GoogleButton title={tr('auth:continueWithGoogle')} {...button('google')} /> : null}
      {showTerms ? <TermsConsent /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center' },
  line: { flex: 1, height: 1 },
});
