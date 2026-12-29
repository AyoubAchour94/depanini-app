import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { signInWithGoogle } from '@/auth/firebase-auth';
import { isGoogleSignInAvailable } from '@/auth/google';
import type { LanguageCode } from '@/i18n';
import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { SignInScreen } from './SignInScreen';
import { SignUpScreen } from './SignUpScreen';

jest.mock('@/auth/google', () => ({ isGoogleSignInAvailable: jest.fn(() => true) }));
jest.mock('@/auth/firebase-auth', () => ({ signInWithGoogle: jest.fn(async () => 'done') }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signed-out' }) }));

const renderScreen = (ui: ReactElement, language?: LanguageCode) =>
  renderWithI18n(<QueryClientProvider client={createTestQueryClient()}>{ui}</QueryClientProvider>, {
    language,
  });

const googleButton = () => screen.getByRole('button', { name: 'Continue with Google' });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(isGoogleSignInAvailable).mockReturnValue(true);
});

describe.each([
  ['sign-in', <SignInScreen key="in" />],
  ['sign-up', <SignUpScreen key="up" />],
])('Google on the %s screen', (_name, ui) => {
  it('signs in with Google', async () => {
    await renderScreen(ui);
    await fireEvent.press(googleButton());
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the terms next to a button that can create an account', async () => {
    await renderScreen(ui);
    expect(screen.getAllByText(/By creating an account you accept/)).toHaveLength(1);
  });

  it('has no button when Google is not available', async () => {
    jest.mocked(isGoogleSignInAvailable).mockReturnValue(false);
    await renderScreen(ui);
    expect(screen.queryByText('Continue with Google')).toBeNull();
    expect(screen.queryByText('or')).toBeNull();
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
  });
});

describe('Google sign-in outcomes', () => {
  it('says nothing when the user cancels, and can be tried again', async () => {
    jest.mocked(signInWithGoogle).mockResolvedValueOnce('cancelled');
    await renderScreen(<SignInScreen />);
    await fireEvent.press(googleButton());
    await waitFor(() => expect(googleButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();

    await fireEvent.press(googleButton());
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledTimes(2));
  });

  it.each([
    [
      'auth/account-exists-with-different-credential',
      'This email already has an account with a password. Sign in with your password.',
    ],
    ['auth/network-request-failed', 'No connection. Check your internet and try again.'],
    [
      'auth/popup-blocked',
      'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
    ],
    [
      'auth/play-services-unavailable',
      'Google sign-in needs an up-to-date Google Play services on this phone.',
    ],
    ['auth/operation-not-allowed', 'This sign-in method is not enabled yet.'],
    // Not "Email or password is incorrect": none was typed.
    ['auth/invalid-credential', 'Something went wrong. Try again.'],
  ])('explains %s', async (code, message) => {
    jest.mocked(signInWithGoogle).mockRejectedValueOnce(Object.assign(new Error(), { code }));
    await renderScreen(<SignInScreen />);
    await fireEvent.press(googleButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it.each([
    ['fr', 'Continuer avec Google', /Votre navigateur a bloqué/],
    ['ar', 'المتابعة باستخدام Google', /حظر المتصفح/],
  ] as const)('is translated to %s', async (language, title, message) => {
    jest
      .mocked(signInWithGoogle)
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/popup-blocked' }));
    await renderScreen(<SignInScreen />, language);
    await fireEvent.press(screen.getByRole('button', { name: title }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
