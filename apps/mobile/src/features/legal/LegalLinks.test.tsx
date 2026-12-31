import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { env } from '@/config/env';
import { i18n } from '@/i18n';
import { ThemeProvider } from '@/theme/theme';

import { LegalSection, TermsConsent } from './LegalLinks';

let openURL: jest.SpyInstance;

beforeEach(() => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(async () => {
  openURL.mockRestore();
  await i18n.changeLanguage('en');
});

describe('legal links', () => {
  it('defaults to the published GitHub Pages addresses', () => {
    expect(env.termsUrl).toBe('https://ayoubachour94.github.io/depanini-app/legal/terms-en/');
    expect(env.privacyUrl).toBe('https://ayoubachour94.github.io/depanini-app/legal/privacy-en/');
  });

  it('opens the Terms and the Privacy policy from the sign-up notice', async () => {
    await render(
      <ThemeProvider>
        <TermsConsent />
      </ThemeProvider>,
    );
    expect(screen.getByText(/By creating an account you accept the/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('link', { name: 'Terms' }));
    expect(openURL).toHaveBeenLastCalledWith(env.termsUrl);

    await fireEvent.press(screen.getByRole('link', { name: 'Privacy policy' }));
    expect(openURL).toHaveBeenLastCalledWith(env.privacyUrl);
  });

  // The app's first render is in French, before the phone's language or the saved one applies.
  it('follows the language when it changes after the first render', async () => {
    await i18n.changeLanguage('fr');
    await render(
      <ThemeProvider>
        <TermsConsent />
      </ThemeProvider>,
    );
    expect(screen.getByText(/En créant un compte, vous acceptez les/)).toBeOnTheScreen();

    for (const [language, sentence, terms, privacy] of [
      ['en', /By creating an account you accept the/, 'Terms', 'Privacy policy'],
      ['ar', /بإنشائك حسابًا، فإنك توافق على/, 'شروط الاستخدام', 'سياسة الخصوصية'],
      [
        'fr',
        /En créant un compte, vous acceptez les/,
        "Conditions d'utilisation",
        'Politique de confidentialité',
      ],
    ] as const) {
      await act(() => i18n.changeLanguage(language));
      expect(screen.getByText(sentence)).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('link', { name: terms }));
      expect(openURL).toHaveBeenLastCalledWith(env.termsUrl);
      await fireEvent.press(screen.getByRole('link', { name: privacy }));
      expect(openURL).toHaveBeenLastCalledWith(env.privacyUrl);
    }
  });

  it('opens both pages from the Account "Legal" section', async () => {
    await render(
      <ThemeProvider>
        <LegalSection />
      </ThemeProvider>,
    );
    expect(screen.getByText('Legal')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Terms of use' }));
    expect(openURL).toHaveBeenLastCalledWith(env.termsUrl);

    await fireEvent.press(screen.getByRole('button', { name: 'Privacy policy' }));
    expect(openURL).toHaveBeenLastCalledWith(env.privacyUrl);
  });

  it('does not crash when the browser cannot open the page', async () => {
    openURL.mockRejectedValue(new Error('no browser'));
    await render(
      <ThemeProvider>
        <LegalSection />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Terms of use' }));
    expect(openURL).toHaveBeenCalledTimes(1);
  });
});
