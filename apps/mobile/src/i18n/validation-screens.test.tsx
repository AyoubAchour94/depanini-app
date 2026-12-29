import { VALIDATION_MESSAGES_EN } from '@depanini/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { signUp } from '@/auth/firebase-auth';
import { SignUpScreen } from '@/features/auth/SignUpScreen';
import { OnboardingScreen } from '@/features/profile/OnboardingScreen';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { DetailsStep } from '@/features/request/DetailsStep';
import { createTestQueryClient } from '@/test/queryClient';
import { variant } from '@/variant/variant';

import { i18n } from '.';

jest.mock('@/firebase/firebase', () => ({ getCurrentIdToken: async () => 'id-token' }));
jest.mock('@/config/env', () => ({ env: { apiUrl: 'http://api.test', environment: 'dev' } }));
jest.mock('@/variant/variant', () => ({
  variant: { isDriverApp: false, brandColor: '#1D4ED8', appName: 'Depanini' },
}));
jest.mock('@/auth/useSignOut', () => ({ useSignOut: () => ({ mutate: jest.fn() }) }));
jest.mock('@/auth/firebase-auth', () => ({ signUp: jest.fn() }));
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'signed-in', user: { uid: 'u1' } }),
}));

/** The account the profile screen edits: the app only opens it with one loaded. */
const me = {
  id: '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e',
  email: 'a@example.com',
  customerProfile: { fullName: 'Amira', phone: '+21622333444' },
  driverProfile: null,
};

function renderScreen(ui: ReactElement) {
  const client = createTestQueryClient();
  client.setQueryData(['me', 'u1'], me);
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function expectNoEnglishValidation() {
  for (const english of Object.values(VALIDATION_MESSAGES_EN)) {
    expect(screen.queryByText(english)).toBeNull();
  }
}

beforeEach(async () => {
  await i18n.changeLanguage('fr');
});

afterEach(async () => {
  variant.isDriverApp = false;
  jest.restoreAllMocks();
  await i18n.changeLanguage('en');
});

describe('validation messages on French screens', () => {
  it('customer onboarding', async () => {
    await renderScreen(<OnboardingScreen />);

    await fireEvent.changeText(screen.getByLabelText('Téléphone'), '123');
    await fireEvent.press(screen.getByRole('button', { name: 'Continuer' }));

    expect(screen.getByText('Indiquez votre nom')).toBeOnTheScreen();
    expect(
      screen.getByText('Indiquez un numéro tunisien : +216 suivi de 8 chiffres'),
    ).toBeOnTheScreen();
    expectNoEnglishValidation();
  });

  it('both steps of driver onboarding', async () => {
    variant.isDriverApp = true;
    await renderScreen(<OnboardingScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Suivant' }));
    expect(screen.getByText('Indiquez votre nom')).toBeOnTheScreen();
    expectNoEnglishValidation();

    await fireEvent.changeText(screen.getByLabelText('Nom complet'), 'Karim');
    await fireEvent.changeText(screen.getByLabelText('Téléphone'), '55666777');
    await fireEvent.press(screen.getByRole('button', { name: 'Suivant' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Terminer' }));

    expect(screen.getByText('Choisissez votre type de camion')).toBeOnTheScreen();
    expect(screen.getByText("Indiquez votre numéro d'immatriculation")).toBeOnTheScreen();
    expectNoEnglishValidation();
  });

  it('profile', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(me));
    await renderScreen(<ProfileScreen />);

    const name = screen.getByDisplayValue('Amira');
    await fireEvent.changeText(name, 'a'.repeat(101));
    await fireEvent.changeText(screen.getByLabelText('Téléphone'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getByText('Le nom est trop long')).toBeOnTheScreen();
    expect(
      screen.getByText('Indiquez un numéro tunisien : +216 suivi de 8 chiffres'),
    ).toBeOnTheScreen();
    expectNoEnglishValidation();
  });

  it('sign-up', async () => {
    jest.mocked(signUp).mockRejectedValue({ code: 'auth/weak-password' });
    await renderScreen(<SignUpScreen />);

    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'a@example.com');
    await fireEvent.changeText(screen.getByLabelText('Mot de passe'), 'abc');
    await fireEvent.changeText(screen.getByLabelText('Confirmer le mot de passe'), 'abd');
    expect(screen.getByText(i18n.t('auth:passwordMismatch'))).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Confirmer le mot de passe'), 'abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Créer un compte' }));
    expect(await screen.findByText(i18n.t('auth:errors.weakPassword'))).toBeOnTheScreen();
  });

  it('request details', async () => {
    await renderScreen(<DetailsStep onConfirm={jest.fn()} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Suivant' }));

    expect(screen.getByText('Choisissez votre type de véhicule')).toBeOnTheScreen();
    expect(screen.getByText('Choisissez le problème')).toBeOnTheScreen();
    expectNoEnglishValidation();
  });
});
