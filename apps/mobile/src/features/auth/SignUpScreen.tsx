import { router } from 'expo-router';
import { useState } from 'react';

import { authErrorMessage } from '@/auth/errors';
import { signUp } from '@/auth/firebase-auth';
import { useSignIn } from '@/auth/useSignIn';
import { useTranslation } from '@/i18n';
import { TermsConsent } from '@/features/legal/LegalLinks';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';

import { AuthLayout } from './AuthLayout';
import { ProviderSignIn } from './ProviderSignIn';

export function SignUpScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const mismatch = confirmation.length > 0 && confirmation !== password;
  // Signing up also signs in; the auth listener then leaves the auth screens.
  const submit = useSignIn(() => signUp(email.trim(), password));

  return (
    <AuthLayout
      title={t('auth:createYourAccount')}
      action={
        <>
          <TermsConsent />
          <Button
            size="big"
            title={t('auth:createAccount')}
            onPress={() => submit.start()}
            loading={submit.isPending}
            disabled={submit.busy || !email.trim() || !password || confirmation !== password}
          />
          <Button kind="link" title={t('auth:haveAccountLink')} onPress={() => router.back()} />
        </>
      }
      error={submit.error ? authErrorMessage(submit.error) : undefined}
      attempt={submit.submittedAt}
      typingError={mismatch ? t('auth:passwordMismatch') : undefined}
    >
      <TextField
        label={t('auth:email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <TextField
        label={t('auth:password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <TextField
        label={t('auth:confirmPassword')}
        value={confirmation}
        onChangeText={setConfirmation}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <ProviderSignIn />
    </AuthLayout>
  );
}
