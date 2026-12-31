import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { isAppleSignInAvailable } from '@/auth/apple';
import { signIn, signInWithApple, signInWithGoogle, signUp } from '@/auth/firebase-auth';
import { isGoogleSignInAvailable } from '@/auth/google';
import type { LanguageCode } from '@/i18n';
import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { SignInScreen } from './SignInScreen';
import { SignUpScreen } from './SignUpScreen';

jest.mock('@/auth/apple', () => ({ isAppleSignInAvailable: jest.fn(() => false) }));
jest.mock('@/auth/google', () => ({ isGoogleSignInAvailable: jest.fn(() => true) }));
jest.mock('@/auth/firebase-auth', () => ({
  signIn: jest.fn(async () => {}),
  signUp: jest.fn(async () => {}),
  signInWithApple: jest.fn(async () => 'done'),
  signInWithGoogle: jest.fn(async () => 'done'),
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signed-out' }) }));

const renderScreen = (ui: ReactElement, language?: LanguageCode) =>
  renderWithI18n(<QueryClientProvider client={createTestQueryClient()}>{ui}</QueryClientProvider>, {
    language,
  });

const appleButton = () => screen.getByRole('button', { name: 'Continue with Apple' });
const googleButton = () => screen.getByRole('button', { name: 'Continue with Google' });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(isGoogleSignInAvailable).mockReturnValue(true);
  jest.mocked(isAppleSignInAvailable).mockReturnValue(false);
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

describe('a failed password sign-in', () => {
  async function failPasswordSignIn() {
    jest
      .mocked(signIn)
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/invalid-credential' }));
    await renderScreen(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    return screen.findByRole('alert');
  }

  it('names Google only when only Google has a button', async () => {
    const alert = await failPasswordSignIn();
    expect(alert).toHaveTextContent(/Tap “Continue with Google” or “Forgot password\?”/);
    expect(alert).not.toHaveTextContent(/Apple/);
  });

  it('names Apple too where its button shows', async () => {
    jest.mocked(isAppleSignInAvailable).mockReturnValue(true);
    expect(await failPasswordSignIn()).toHaveTextContent(/Used Google or Apple before\?/);
  });

  it('names no provider where none has a button', async () => {
    jest.mocked(isGoogleSignInAvailable).mockReturnValue(false);
    const alert = await failPasswordSignIn();
    expect(alert).toHaveTextContent(/tap “Forgot password\?”/);
    expect(alert).not.toHaveTextContent(/Google|Apple/);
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

describe('Apple', () => {
  beforeEach(() => void jest.mocked(isAppleSignInAvailable).mockReturnValue(true));

  it.each([
    ['sign-in', <SignInScreen key="in" />],
    ['sign-up', <SignUpScreen key="up" />],
  ])('comes before Google on the %s screen and signs in', async (_name, ui) => {
    await renderScreen(ui);
    const titles = screen.getAllByText(/^Continue with/).map((text) => text.props.children);
    expect(titles).toEqual(['Continue with Apple', 'Continue with Google']);
    await fireEvent.press(appleButton());
    await waitFor(() => expect(signInWithApple).toHaveBeenCalledTimes(1));
    expect(signInWithGoogle).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('can be the only provider', async () => {
    jest.mocked(isGoogleSignInAvailable).mockReturnValue(false);
    await renderScreen(<SignInScreen />);
    expect(appleButton()).toBeOnTheScreen();
    expect(screen.queryByText('Continue with Google')).toBeNull();
    expect(screen.getAllByText(/By creating an account you accept/)).toHaveLength(1);
  });

  it('is not there when it is not available', async () => {
    jest.mocked(isAppleSignInAvailable).mockReturnValue(false);
    await renderScreen(<SignInScreen />);
    expect(screen.queryByText('Continue with Apple')).toBeNull();
  });

  it('says nothing when the user cancels, and can be tried again', async () => {
    jest.mocked(signInWithApple).mockResolvedValueOnce('cancelled');
    await renderScreen(<SignInScreen />);
    await fireEvent.press(appleButton());
    await waitFor(() => expect(googleButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();
    await fireEvent.press(appleButton());
    await waitFor(() => expect(signInWithApple).toHaveBeenCalledTimes(2));
  });

  it.each([
    [
      'auth/account-exists-with-different-credential',
      'This email already has an account. Sign in the way you did before.',
    ],
    ['auth/network-request-failed', 'No connection. Check your internet and try again.'],
    [
      'auth/popup-blocked',
      'Your browser blocked the Apple window. Allow pop-ups for this site and try again.',
    ],
    [
      'auth/apple-unavailable',
      'Sign in with Apple is not available right now. Check in Settings that this device is signed in to an Apple Account, then try again.',
    ],
    ['auth/operation-not-allowed', 'This sign-in method is not enabled yet.'],
    ['auth/invalid-credential', 'Something went wrong. Try again.'],
  ])('explains %s', async (code, message) => {
    jest.mocked(signInWithApple).mockRejectedValueOnce(Object.assign(new Error(), { code }));
    await renderScreen(<SignInScreen />);
    await fireEvent.press(appleButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it.each([
    ['fr', /La connexion avec Apple n'est pas disponible/],
    ['ar', /تسجيل الدخول باستخدام Apple غير متاح/],
  ] as const)('explains errors in %s', async (language, message) => {
    jest
      .mocked(signInWithApple)
      .mockRejectedValueOnce(Object.assign(new Error(), { code: 'auth/apple-unavailable' }));
    await renderScreen(<SignInScreen />, language);
    // iOS translates its own button, so the stand-in keeps its English text.
    await fireEvent.press(appleButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});

describe('one sign-in at a time', () => {
  const pending = () => new Promise<never>(() => {});

  beforeEach(() => void jest.mocked(isAppleSignInAvailable).mockReturnValue(true));

  /** Tries every way to sign in, the keyboard's submit key included. */
  async function tryEverything() {
    // A button that is busy shows a spinner instead of its name.
    const email = screen.queryByRole('button', { name: 'Sign in' });
    if (email) await fireEvent.press(email);
    await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
    await fireEvent.press(screen.getByTestId('apple-button'));
    const google = screen.queryByRole('button', { name: 'Continue with Google' });
    if (google) await fireEvent.press(google);
  }

  const calls = () =>
    [signIn, signInWithApple, signInWithGoogle].map((fn) => jest.mocked(fn).mock.calls.length);

  async function renderFilledIn() {
    await renderScreen(<SignInScreen />);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'ali@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
  }

  it('ignores the others while the email sign-in runs', async () => {
    jest.mocked(signIn).mockImplementationOnce(pending);
    await renderFilledIn();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(googleButton()).toBeDisabled());
    await tryEverything();
    expect(calls()).toEqual([1, 0, 0]);
  });

  it('ignores the others while Apple runs', async () => {
    jest.mocked(signInWithApple).mockImplementationOnce(pending);
    await renderFilledIn();
    await fireEvent.press(appleButton());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled());
    await waitFor(() => expect(googleButton()).toBeDisabled());
    await tryEverything();
    expect(calls()).toEqual([0, 1, 0]);
  });

  it('ignores the others while Google runs, on sign-up too', async () => {
    jest.mocked(signInWithGoogle).mockImplementationOnce(pending);
    // Sign-up opens on top of sign-in, which stays mounted.
    await renderScreen(
      <>
        <SignInScreen />
        <SignUpScreen />
      </>,
    );
    const [, email] = screen.getAllByLabelText('Email');
    await fireEvent.changeText(email!, 'ali@example.com');
    await fireEvent.changeText(screen.getAllByLabelText('Password')[1]!, 'secret1');
    await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'secret1');
    const create = screen.getByRole('button', { name: 'Create account' });
    expect(create).toBeEnabled();

    await fireEvent.press(screen.getAllByRole('button', { name: 'Continue with Google' })[0]!);
    await waitFor(() => expect(create).toBeDisabled());
    await fireEvent.press(create);
    expect(signUp).not.toHaveBeenCalled();
  });

  it('frees the others when it fails', async () => {
    jest.mocked(signInWithApple).mockRejectedValueOnce(new Error('boom'));
    await renderFilledIn();
    await fireEvent.press(appleButton());
    expect(await screen.findByRole('alert')).toBeOnTheScreen();
    await waitFor(() => expect(googleButton()).toBeEnabled());
    await fireEvent.press(googleButton());
    await waitFor(() => expect(calls()).toEqual([0, 1, 1]));
    // The old message goes with the next render.
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  // Waiting for the network instead would show nothing and block every other way to sign in.
  it('fails with a message when the phone is offline, and frees the others', async () => {
    const offline = Object.assign(new Error(), { code: 'auth/network-request-failed' });
    jest.mocked(signIn).mockRejectedValueOnce(offline);
    onlineManager.setOnline(false);
    try {
      await renderFilledIn();
      await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No connection. Check your internet and try again.',
      );
      await waitFor(() => expect(googleButton()).toBeEnabled());
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
