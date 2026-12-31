import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { sendPasswordReset } from '@/auth/firebase-auth';
import { i18n, type LanguageCode } from '@/i18n';
import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { ForgotPasswordScreen } from './ForgotPasswordScreen';

jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signed-out' }) }));
jest.mock('@/auth/firebase-auth', () => ({ sendPasswordReset: jest.fn(async () => {}) }));

const renderScreen = (language?: LanguageCode) =>
  renderWithI18n(
    <QueryClientProvider client={createTestQueryClient()}>
      <ForgotPasswordScreen />
    </QueryClientProvider>,
    { language },
  );

const emailField = () => screen.getByLabelText(i18n.t('auth:email'));
const pressEnter = () => fireEvent(emailField(), 'submitEditing');

beforeEach(() => jest.clearAllMocks());

describe('offline', () => {
  afterEach(() => onlineManager.setOnline(true));

  it.each(['en', 'fr', 'ar'] as const)(
    'fails at once with the offline message and does not send later, %s',
    async (language) => {
      jest
        .mocked(sendPasswordReset)
        .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/network-request-failed' }));
      onlineManager.setOnline(false);
      await renderScreen(language);
      await fireEvent.changeText(emailField(), 'a@example.com');
      await pressEnter();
      expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth:errors.network'));
      await act(async () => onlineManager.setOnline(true));
      expect(sendPasswordReset).toHaveBeenCalledTimes(1);
    },
  );
});

it.each(['en', 'fr', 'ar'] as const)(
  'says that the email is missing on Enter, without asking Firebase, %s',
  async (language) => {
    await renderScreen(language);
    await fireEvent.changeText(emailField(), '  ');
    await pressEnter();
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('auth:errors.invalidEmail'));
    expect(sendPasswordReset).not.toHaveBeenCalled();
  },
);

it('sends once the missing email is filled in', async () => {
  await renderScreen();
  await pressEnter();
  await screen.findByRole('alert');
  await fireEvent.changeText(emailField(), ' a@example.com ');
  await pressEnter();
  await waitFor(() => expect(sendPasswordReset).toHaveBeenCalledWith('a@example.com'));
  expect(await screen.findByText('Check your email')).toBeOnTheScreen();
});

// Whether there is an account for an email must not show.
it('shows the same screen for an email without an account', async () => {
  jest
    .mocked(sendPasswordReset)
    .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/user-not-found' }));
  await renderScreen();
  await fireEvent.changeText(emailField(), 'nobody@example.com');
  await pressEnter();
  expect(await screen.findByText('Check your email')).toBeOnTheScreen();
  expect(screen.queryByRole('alert')).toBeNull();
});
