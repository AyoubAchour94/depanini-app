import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { ApiError } from '@/api/client';
import { apiErrorText } from '@/api/errorText';
import { deleteAccount } from '@/api/me';
import { useAuth } from '@/auth/AuthProvider';
import type { ProviderName } from '@/auth/auth-user';
import { authErrorCode, authErrorMessage, providerErrorMessage } from '@/auth/errors';
import {
  deleteCurrentUser,
  reauthenticate,
  reauthenticateWithApple,
  reauthenticateWithGoogle,
  revokeAppleAccess,
} from '@/auth/firebase-auth';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { translate, useTranslation } from '@/i18n';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

/**
 * Confirms and deletes the account in both apps (App Store 5.1.1(v), Google
 * Play). Asking for the password first, or for the Apple or Google account when
 * there is no password, means Firebase will accept the user deletion that follows: it
 * refuses one after an old sign-in (`auth/requires-recent-login`), which would
 * otherwise leave a sign-in without an account. Once the Firebase user is gone,
 * the auth listener reports a sign-out and the router returns to sign-in.
 */
export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const provider = auth.status === 'signed-in' ? auth.user.confirmWith : undefined;
  const [password, setPassword] = useState('');
  const remove = useMutation({
    mutationFn: async () => {
      let appleCode: string | undefined;
      if (provider === 'apple') {
        const confirmation = await reauthenticateWithApple();
        if (confirmation.result === 'cancelled') return 'cancelled';
        appleCode = confirmation.authorizationCode;
      } else if (provider === 'google') {
        if ((await reauthenticateWithGoogle()) === 'cancelled') return 'cancelled';
      } else {
        await reauthenticate(password);
      }
      // The API can't delete Firebase users, so the app does it after.
      await deleteAccount();
      // Only now that it can't be undone, and while there is still a session to do it with.
      if (provider === 'apple') await revokeAppleAccess(appleCode);
      await deleteCurrentUser();
      return 'deleted';
    },
    // Drop the deleted account's cached API data.
    onSuccess: (outcome) => {
      if (outcome === 'deleted') queryClient.clear();
    },
  });

  return (
    <AuthLayout
      title={t('account:delete.title')}
      subtitle={t('account:delete.subtitle')}
      error={remove.isError ? deleteErrorMessage(remove.error, provider) : undefined}
      action={
        <>
          <Button
            size="big"
            kind="danger"
            title={t('account:delete.confirm')}
            onPress={() => remove.mutate()}
            loading={remove.isPending}
            disabled={!provider && !password}
          />
          <Button kind="link" title={t('account:delete.keep')} onPress={() => router.back()} />
        </>
      }
    >
      {provider ? (
        <Text>
          {provider === 'apple'
            ? t('account:delete.confirmWithApple')
            : t('account:delete.confirmWithGoogle')}
        </Text>
      ) : (
        <TextField
          label={t('auth:password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          placeholder={t('account:delete.passwordPlaceholder')}
        />
      )}
    </AuthLayout>
  );
}

function deleteErrorMessage(error: Error, provider: ProviderName | undefined): string {
  if (error instanceof ApiError) {
    return apiErrorText(error, translate('account:delete.failed'));
  }
  if (provider) return providerErrorMessage(provider, error);
  // Only the password is asked for here, so don't mention the email.
  const code = authErrorCode(error);
  return code === 'auth/invalid-credential' || code === 'auth/wrong-password'
    ? translate('account:delete.wrongPassword')
    : authErrorMessage(error);
}
