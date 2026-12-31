import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Dimensions, Linking, StyleSheet } from 'react-native';

import { i18n, LANGUAGE_CODES } from '@/i18n';
import { ThemeProvider } from '@/theme/theme';

import { LegalSection, openLegalUrl, TermsConsent } from './LegalLinks';

const PAGES = 'https://ayoubachour94.github.io/depanini-app';

/** The published page of a language by default. */
const page = (name: 'terms' | 'privacy', language: string) => `${PAGES}/legal/${name}-${language}/`;

let openURL: jest.SpyInstance;

beforeEach(() => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(async () => {
  openURL.mockRestore();
  await i18n.changeLanguage('en');
});

describe('legal links', () => {
  it.each(LANGUAGE_CODES.flatMap((code) => [`terms-${code}`, `privacy-${code}`]))(
    'has the default page %s in docs/legal, at the address the app opens',
    (name) => {
      const source = readFileSync(
        join(__dirname, '../../../../../docs/legal', `${name}.md`),
        'utf8',
      );
      expect(source).toMatch(new RegExp(`^permalink: /legal/${name}/\r?$`, 'm'));
    },
  );

  // As the app's texts: a regional variant gets its language, anything else French.
  it.each([
    ['en-GB', 'en'],
    ['ar-TN', 'ar'],
    ['de', 'fr'],
  ])('opens the %s reader the %s page', async (language, expected) => {
    await i18n.changeLanguage(language);
    openLegalUrl('https://example.com/{lang}/terms?lang={lang}');
    expect(openURL).toHaveBeenLastCalledWith(
      `https://example.com/${expected}/terms?lang=${expected}`,
    );
  });

  it('opens a fixed address as it is', async () => {
    await i18n.changeLanguage('ar');
    openLegalUrl('https://example.com/terms');
    expect(openURL).toHaveBeenLastCalledWith('https://example.com/terms');
  });

  it('opens the Terms and the Privacy policy from the sign-up notice', async () => {
    await render(
      <ThemeProvider>
        <TermsConsent />
      </ThemeProvider>,
    );
    expect(screen.getByText(/By creating an account you accept the/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('link', { name: 'Terms' }));
    expect(openURL).toHaveBeenLastCalledWith(page('terms', 'en'));

    await fireEvent.press(screen.getByRole('link', { name: 'Privacy policy' }));
    expect(openURL).toHaveBeenLastCalledWith(page('privacy', 'en'));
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
      expect(openURL).toHaveBeenLastCalledWith(page('terms', language));
      await fireEvent.press(screen.getByRole('link', { name: privacy }));
      expect(openURL).toHaveBeenLastCalledWith(page('privacy', language));
    }
  });

  // A phone takes a tap on a link anywhere in its line, so the line is what must be 44 high. The
  // links have it too: on Android a span's own line height would win over the sentence's.
  it.each([1, 1.3, 1.6])('gives the links 44 high lines at font scale %s', async (fontScale) => {
    const window = jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 360, height: 640, scale: 2, fontScale });
    await render(
      <ThemeProvider>
        <TermsConsent />
      </ThemeProvider>,
    );
    const lineHeight = (element: ReturnType<typeof screen.getByText>) =>
      StyleSheet.flatten(element.props.style).lineHeight as number;
    const sentence = lineHeight(screen.getByText(/By creating an account/));
    expect(sentence * fontScale).toBeGreaterThanOrEqual(44);
    for (const name of ['Terms', 'Privacy policy']) {
      expect(lineHeight(screen.getByRole('link', { name }))).toBe(sentence);
    }
    window.mockRestore();
  });

  it('opens both pages from the Account "Legal" section, also after a language switch', async () => {
    await render(
      <ThemeProvider>
        <LegalSection />
      </ThemeProvider>,
    );
    expect(screen.getByText('Legal')).toBeOnTheScreen();

    for (const [language, terms, privacy] of [
      ['en', 'Terms of use', 'Privacy policy'],
      ['ar', i18n.t('legal:terms', { lng: 'ar' }), i18n.t('legal:privacy', { lng: 'ar' })],
      ['fr', i18n.t('legal:terms', { lng: 'fr' }), i18n.t('legal:privacy', { lng: 'fr' })],
    ] as const) {
      await act(() => i18n.changeLanguage(language));
      await fireEvent.press(screen.getByRole('button', { name: terms }));
      expect(openURL).toHaveBeenLastCalledWith(page('terms', language));
      await fireEvent.press(screen.getByRole('button', { name: privacy }));
      expect(openURL).toHaveBeenLastCalledWith(page('privacy', language));
    }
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
