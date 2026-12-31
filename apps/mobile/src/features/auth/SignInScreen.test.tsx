import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen } from '@testing-library/react-native';

import { signIn } from '@/auth/firebase-auth';
import { i18n, type LanguageCode } from '@/i18n';
import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { SignInScreen } from './SignInScreen';

jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signed-out' }) }));
jest.mock('@/auth/firebase-auth', () => ({ signIn: jest.fn(async () => {}) }));

describe.each(['en', 'fr', 'ar'] as const)('Enter with an empty field, %s', (language) => {
  async function enterWith(email: string, password: string, lng: LanguageCode = language) {
    await renderWithI18n(
      <QueryClientProvider client={createTestQueryClient()}>
        <SignInScreen />
      </QueryClientProvider>,
      { language: lng },
    );
    await fireEvent.changeText(screen.getByLabelText(i18n.t('auth:email')), email);
    const field = screen.getByLabelText(i18n.t('auth:password'));
    await fireEvent.changeText(field, password);
    await fireEvent(field, 'submitEditing');
    return screen.findByRole('alert');
  }

  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['the email', '', 'secret1', 'invalidEmail'],
    ['both', ' ', '', 'invalidEmail'],
    ['the password', 'a@example.com', '', 'passwordRequired'],
  ])('says that %s is missing', async (_which, email, password, key) => {
    const alert = await enterWith(email, password);
    // The key's own text, not the key.
    expect(i18n.exists(`auth:errors.${key}`)).toBe(true);
    expect(alert).toHaveTextContent(i18n.t(`auth:errors.${key}`));
    expect(signIn).not.toHaveBeenCalled();
  });
});
