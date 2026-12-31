import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { ScrollView, View, type ViewProps } from 'react-native';
import { I18nextProvider } from 'react-i18next';

import { signIn } from '@/auth/firebase-auth';
import { i18n } from '@/i18n';
import { createTestQueryClient } from '@/test/queryClient';
import { renderWithI18n } from '@/test/render';

import { AuthLayout, Notice } from './AuthLayout';
import { SignInScreen } from './SignInScreen';

jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ status: 'signed-out' }) }));
jest.mock('@/auth/firebase-auth', () => ({ signIn: jest.fn(async () => {}) }));

type Done = (x: number, y: number, width: number, height: number) => void;

/** Where the form's frame, its header and a message are on the screen. */
let tops = { frame: 0, header: 0, alert: 0 };
let scrollTo: jest.SpyInstance;

beforeEach(() => {
  // Jest lays nothing out. A 400 high frame, scrolled 200 down, with the message above it.
  jest.clearAllMocks(); // The preset's own mocks keep their calls.
  tops = { frame: 0, header: -176, alert: -100 };
  scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
  // The preset's mock of View is a class, which the types don't show.
  const mockView = View as unknown as { prototype: { measureInWindow: (done: Done) => void } };
  jest.spyOn(mockView.prototype, 'measureInWindow').mockImplementation(function (
    this: { props: ViewProps },
    done: Done,
  ) {
    const { testID, accessibilityRole } = this.props;
    if (accessibilityRole === 'alert') done(0, tops.alert, 312, 60);
    else if (testID === 'auth-header') done(0, tops.header, 312, 60);
    else done(0, tops.frame, 360, 400);
  });
});

afterEach(() => jest.restoreAllMocks());

/** Renders, and gives a `rerender` that updates that screen instead of mounting a new one. */
async function renderScreen(ui: ReactElement) {
  const { rerender } = await renderWithI18n(ui);
  return (next: ReactElement) => rerender(<I18nextProvider i18n={i18n}>{next}</I18nextProvider>);
}

/** The content offset that leaves a 16 gap above the message: 24 padding + 76 below the header - 16. */
const TO_ALERT = { y: 84, animated: false };

const layout = (props: { error?: string; typingError?: string; subtitle?: string }) => (
  <AuthLayout title="Title" {...props} />
);

it('brings a new error that is off screen into view', async () => {
  const rerender = await renderScreen(layout({}));
  expect(scrollTo).not.toHaveBeenCalled();
  await rerender(layout({ error: 'Wrong' }));
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenCalledWith(TO_ALERT);
});

it('does it again when the same error comes back', async () => {
  const rerender = await renderScreen(layout({ error: 'Wrong' }));
  await rerender(layout({}));
  await rerender(layout({ error: 'Wrong' }));
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

it('stays put while there is no new error', async () => {
  const rerender = await renderScreen(layout({ error: 'Wrong' }));
  scrollTo.mockClear();
  await rerender(layout({ error: 'Wrong', subtitle: 'Typing' }));
  await rerender(layout({}));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('stays put when the error is already in view', async () => {
  tops = { frame: 0, header: 24, alert: 100 };
  await renderWithI18n(layout({ error: 'Wrong' }));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('brings up an error that is below what can be seen, as with the keyboard open', async () => {
  tops = { frame: 0, header: 24, alert: 380 };
  await renderWithI18n(layout({ error: 'Wrong' }));
  expect(scrollTo).toHaveBeenCalledWith({ y: 364, animated: false });
});

it('brings a message among the fields into view too', async () => {
  await renderWithI18n(
    <AuthLayout title="Title">
      <Notice tone="danger" text="Window closed" />
    </AuthLayout>,
  );
  expect(scrollTo).toHaveBeenCalledWith(TO_ALERT);
});

it('does not move for a message about what is being typed, or when that one goes', async () => {
  const rerender = await renderScreen(layout({ typingError: 'No match' }));
  expect(screen.getByRole('alert')).toHaveTextContent('No match');
  expect(scrollTo).not.toHaveBeenCalled();

  await rerender(layout({ error: 'Email in use' }));
  scrollTo.mockClear();
  await rerender(layout({ error: 'Email in use', typingError: 'No match' }));
  expect(screen.getByRole('alert')).toHaveTextContent('No match');
  await rerender(layout({ error: 'Email in use' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Email in use');
  expect(scrollTo).not.toHaveBeenCalled();
});

it('shows the sign-in error again on a second press', async () => {
  // As over a network: the screen shows the attempt running before it is refused.
  jest.mocked(signIn).mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        setTimeout(() => reject(Object.assign(new Error(), { code: 'auth/wrong-password' })), 20);
      }),
  );
  await renderWithI18n(
    <QueryClientProvider client={createTestQueryClient()}>
      <SignInScreen />
    </QueryClientProvider>,
  );
  await fireEvent.changeText(screen.getByLabelText('Email'), 'a@example.com');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'secret1');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(1));
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(scrollTo).toHaveBeenCalledTimes(2));
});
