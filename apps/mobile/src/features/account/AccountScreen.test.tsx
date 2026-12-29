import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import { i18n } from '@/i18n';
import { LANGUAGE_PREFERENCE_KEY, LanguageProvider } from '@/i18n/language';
import { renderWithI18n } from '@/test/render';
import { THEME_PREFERENCE_KEY, ThemeProvider } from '@/theme/theme';
import { variant } from '@/variant/variant';

import { AccountScreen } from './AccountScreen';

let mockDeviceLanguages: string[] = ['en'];
jest.mock('expo-localization', () => ({
  getLocales: () => mockDeviceLanguages.map((languageCode) => ({ languageCode })),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
// The same object on every render, like the query cache's data.
let mockMe: object | undefined;
jest.mock('@/api/me', () => ({
  useMe: () => ({ data: mockMe, isError: false }),
}));
jest.mock('@/variant/variant', () => ({
  variant: { isDriverApp: false, brandColor: '#1D4ED8', appName: 'Depanini' },
}));
jest.mock('@/auth/useSignOut', () => ({
  useSignOut: () => ({ mutate: jest.fn(), isPending: false }),
}));

// Changing the direction restarts the app, which a test cannot do.
const mockApplyDirection = jest.fn(async (_language: string) => {});
jest.mock('@/i18n/direction', () => ({
  ...jest.requireActual('@/i18n/direction'),
  applyDirection: (language: string) => mockApplyDirection(language),
}));

beforeEach(async () => {
  mockApplyDirection.mockClear();
  mockDeviceLanguages = ['en'];
  mockMe = undefined;
  variant.isDriverApp = false;
  await AsyncStorage.clear();
});

const appearance = () => within(screen.getByLabelText('Appearance'));
const language = () => within(screen.getByLabelText('Language'));

describe('AccountScreen appearance setting', () => {
  it('saves the chosen appearance on the device', async () => {
    await render(
      <ThemeProvider>
        <AccountScreen />
      </ThemeProvider>,
    );
    expect(appearance().getByRole('radio', { name: 'System' })).toBeChecked();

    await fireEvent.press(appearance().getByRole('radio', { name: 'Dark' }));

    expect(appearance().getByRole('radio', { name: 'Dark' })).toBeChecked();
    await waitFor(async () =>
      expect(await AsyncStorage.getItem(THEME_PREFERENCE_KEY)).toBe('dark'),
    );
  });

  it('shows the saved appearance on the next start', async () => {
    await AsyncStorage.setItem(THEME_PREFERENCE_KEY, 'light');
    await render(
      <ThemeProvider>
        <AccountScreen />
      </ThemeProvider>,
    );
    await waitFor(() => expect(appearance().getByRole('radio', { name: 'Light' })).toBeChecked());
  });
});

describe('AccountScreen language setting', () => {
  const renderScreen = () =>
    renderWithI18n(
      <ThemeProvider>
        <LanguageProvider>
          <AccountScreen />
        </LanguageProvider>
      </ThemeProvider>,
    );

  it('offers System and the three languages, with System selected by default', async () => {
    await renderScreen();
    for (const name of ['System', 'Français', 'العربية', 'English']) {
      expect(language().getByRole('radio', { name })).toBeOnTheScreen();
    }
    expect(language().getByRole('radio', { name: 'System' })).toBeChecked();
  });

  it('rewrites the truck of the driver at once when the language changes', async () => {
    variant.isDriverApp = true;
    mockMe = {
      email: 'driver@example.com',
      driverProfile: {
        fullName: 'Karim',
        phone: '+21655666777',
        truckType: 'flatbed',
        plateNumber: '123 TU 4567',
      },
    };
    await renderScreen();
    expect(screen.getByText('Flatbed · \u2066123 TU 4567\u2069')).toBeOnTheScreen();

    await fireEvent.press(language().getByRole('radio', { name: 'Français' }));
    expect(screen.getByText('Plateau · \u2066123 TU 4567\u2069')).toBeOnTheScreen();

    const french = within(screen.getByLabelText('Langue'));
    await fireEvent.press(french.getByRole('radio', { name: 'العربية' }));
    expect(screen.getByText('مسطحة · \u2066123 TU 4567\u2069')).toBeOnTheScreen();

    const arabic = within(screen.getByLabelText('اللغة'));
    await fireEvent.press(arabic.getByRole('radio', { name: 'English' }));
    expect(screen.getByText('Flatbed · \u2066123 TU 4567\u2069')).toBeOnTheScreen();
  });

  it('saves the chosen language on the device and applies it', async () => {
    await renderScreen();

    await fireEvent.press(language().getByRole('radio', { name: 'Français' }));

    // The screen is French now, so its Language group is called Langue.
    expect(
      within(screen.getByLabelText('Langue')).getByRole('radio', { name: 'Français' }),
    ).toBeChecked();
    await waitFor(async () =>
      expect(await AsyncStorage.getItem(LANGUAGE_PREFERENCE_KEY)).toBe('fr'),
    );
    expect(i18n.language).toBe('fr');
  });

  it('shows the saved language on the next start', async () => {
    await AsyncStorage.setItem(LANGUAGE_PREFERENCE_KEY, 'ar');
    await renderScreen();
    await waitFor(() =>
      expect(
        within(screen.getByLabelText('اللغة')).getByRole('radio', { name: 'العربية' }),
      ).toBeChecked(),
    );
    expect(i18n.language).toBe('ar');
  });

  it('lets a long email wrap before its @ and dots, not inside a word', async () => {
    mockMe = { email: 'amine.trabelsi@example.com', driverProfile: null };
    await renderScreen();
    // Zero-width spaces: places where the line may break.
    expect(screen.getByText('amine\u200B.trabelsi\u200B@example\u200B.com')).toBeOnTheScreen();
  });

  it('follows the phone under System', async () => {
    mockDeviceLanguages = ['de', 'ar'];
    await renderScreen();
    await waitFor(() => expect(i18n.language).toBe('ar'));
  });

  it('shows Arabic once chosen and turns the layout right to left', async () => {
    await renderScreen();
    await waitFor(() => expect(mockApplyDirection).toHaveBeenCalledWith('en'));
    await fireEvent.press(language().getByRole('radio', { name: 'العربية' }));
    expect(screen.getByLabelText('اللغة')).toBeOnTheScreen();
    expect(screen.getByText('تسجيل الخروج')).toBeOnTheScreen();
    expect(mockApplyDirection).toHaveBeenLastCalledWith('ar');
  });

  it('does not apply the direction before the saved language is known', async () => {
    await AsyncStorage.setItem(LANGUAGE_PREFERENCE_KEY, 'fr');
    mockDeviceLanguages = ['ar'];
    await renderScreen();
    await waitFor(() => expect(mockApplyDirection).toHaveBeenCalled());
    expect(mockApplyDirection.mock.calls).toEqual([['fr']]);
  });
});
