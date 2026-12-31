import { i18n } from '@/i18n';

import { authErrorMessage, passwordSignInErrorMessage } from './errors';

describe('authErrorMessage', () => {
  it('maps a known Firebase error code', () => {
    expect(authErrorMessage({ code: 'auth/email-already-in-use' })).toBe(
      'An account with this email already exists. Sign in instead.',
    );
  });

  it('gives the same message for a wrong password and an unknown email', () => {
    expect(authErrorMessage({ code: 'auth/wrong-password' })).toBe(
      authErrorMessage({ code: 'auth/user-not-found' }),
    );
  });

  it('falls back to a generic message', () => {
    expect(authErrorMessage({ code: 'auth/internal-error' })).toBe(
      'Something went wrong. Try again.',
    );
    expect(authErrorMessage(new Error('boom'))).toBe('Something went wrong. Try again.');
    expect(authErrorMessage(undefined)).toBe('Something went wrong. Try again.');
  });
});

describe('passwordSignInErrorMessage', () => {
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  const wrong = { code: 'auth/invalid-credential' };
  const base = 'Email or password is incorrect.';

  it.each([
    [
      'Google',
      { google: true, apple: false },
      'Used Google before? Tap “Continue with Google” or “Forgot password?”',
    ],
    [
      'Apple',
      { google: false, apple: true },
      'Used Apple before? Tap “Continue with Apple” or “Forgot password?”',
    ],
    [
      'Google and Apple',
      { google: true, apple: true },
      'Used Google or Apple before? Continue with it or tap “Forgot password?”',
    ],
    ['no provider', { google: false, apple: false }, 'To set a new one, tap “Forgot password?”'],
  ])('adds the way back in where %s is offered', (_name, offered, hint) => {
    expect(passwordSignInErrorMessage(wrong, offered)).toBe(`${base} ${hint}`);
  });

  it('says the same for every code that means a wrong email or password', () => {
    const offered = { google: true, apple: true };
    for (const code of ['auth/wrong-password', 'auth/user-not-found']) {
      expect(passwordSignInErrorMessage({ code }, offered)).toBe(
        passwordSignInErrorMessage(wrong, offered),
      );
    }
  });

  it.each([
    'auth/invalid-email',
    'auth/too-many-requests',
    'auth/network-request-failed',
    'auth/user-disabled',
    'auth/internal-error',
  ])('adds nothing to %s', (code) => {
    expect(passwordSignInErrorMessage({ code }, { google: true, apple: true })).toBe(
      authErrorMessage({ code }),
    );
  });

  it.each([
    [
      'fr',
      "L'e-mail ou le mot de passe est incorrect. Déjà utilisé Google\u00a0? Touchez «\u00a0Continuer avec Google\u00a0» ou «\u00a0Mot de passe oublié\u00a0?\u00a0»",
    ],
    [
      'ar',
      'البريد الإلكتروني أو كلمة المرور غير صحيحة. استعملت Google من قبل؟ اضغط «المتابعة باستخدام Google» أو «نسيت كلمة المرور؟»',
    ],
  ])('is translated to %s', async (language, message) => {
    await i18n.changeLanguage(language);
    expect(passwordSignInErrorMessage(wrong, { google: true, apple: false })).toBe(message);
  });
});
