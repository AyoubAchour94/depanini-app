import { type Browser, expect, type Page } from '@playwright/test';

// Signing in through the Auth emulator's own provider window (Google, Apple), shared by the
// provider specs: no real accounts, and the real API.
import { stubMap } from './mapStub';

export const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(
  /\/$/,
  '',
);
const API_URL = (process.env.E2E_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');

export const PROFILE = { fullName: 'Amine Trabelsi', phone: '+21622333444' };

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Earlier screens stay mounted but hidden, so a label can exist twice. */
export const field = (page: Page, label: string) => page.locator(`[aria-label="${label}"]:visible`);

export async function emulator(endpoint: string, body: object) {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=fake-api-key`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  return { status: res.status, body: (await res.json()) as { idToken: string; localId: string } };
}

/** Links Apple to an existing user, as signing in with Apple does for a verified address. */
export async function linkApple(idToken: string, email: string) {
  const claims = JSON.stringify({ sub: `apple-${email}`, email, email_verified: true });
  const { status } = await emulator('signInWithIdp', {
    idToken,
    postBody: new URLSearchParams({ id_token: claims, providerId: 'apple.com' }).toString(),
    requestUri: 'http://localhost',
    returnSecureToken: true,
  });
  expect(status).toBe(200);
}

/** Whether a Firebase user has this address; asks the emulator as its owner. */
export async function userExists(email: string): Promise<boolean> {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/depanini-dev/accounts:lookup`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
      body: JSON.stringify({ email: [email] }),
    },
  );
  expect(res.status).toBe(200);
  return Boolean(((await res.json()) as { users?: unknown[] }).users?.length);
}

/** Does what the link in the last reset email does: the emulator sends none, but keeps the link. */
export async function resetPassword(email: string, newPassword: string) {
  const res = await fetch(`${AUTH_EMULATOR}/emulator/v1/projects/depanini-dev/oobCodes`);
  const { oobCodes } = (await res.json()) as {
    oobCodes: { email: string; requestType: string; oobCode: string }[];
  };
  const sent = oobCodes.findLast((c) => c.email === email && c.requestType === 'PASSWORD_RESET');
  expect(sent, `a reset email to ${email}`).toBeDefined();
  const { status } = await emulator('resetPassword', { oobCode: sent!.oobCode, newPassword });
  expect(status).toBe(200);
}

/** Counts the account deletions this page asks the API for. */
export function watchDeletions(page: Page): string[] {
  const deletions: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'DELETE') deletions.push(r.url());
  });
  return deletions;
}

export async function api(token: string, method: string, path: string, body?: object) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.status, `${method} ${path}`).toBeLessThan(300);
  return res;
}

/** The sign-in screen in a fresh browser, in English. */
export async function openSignIn(browser: Browser, userAgent?: string) {
  const context = await browser.newContext({
    userAgent,
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await stubMap(page, 'light');
  await page.goto(CUSTOMER_URL);
  await expect(button(page, 'Continue with Google')).toBeVisible({ timeout: 120_000 });
  return { context, page };
}

/** Presses `name` and returns the provider's window it opens. */
export async function openProvider(page: Page, name: string) {
  const popup = page.waitForEvent('popup');
  await button(page, name).click();
  return popup;
}

/**
 * Adds an account in the emulator's window and signs in with it; `name` is optional there. Its
 * buttons show before they work: the window first waits for a script from a CDN.
 */
export async function useNewAccount(popup: Page, email: string, name = PROFILE.fullName) {
  await popup.waitForLoadState();
  await popup.locator('.js-new-account').click();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#display-name-input').fill(name);
  await popup.locator('#sign-in').click();
}

/** Picks an account the emulator already knows, as Google's account chooser does. */
export async function chooseAccount(popup: Page, email: string) {
  await popup.waitForLoadState();
  await popup.locator('.js-reuse-account', { hasText: email }).click();
}

/** The account the app loaded from the API. */
export const accountId = async (page: Page, action: () => Promise<unknown>) => {
  const response = page.waitForResponse(
    (r) => r.url() === `${API_URL}/me` && r.request().method() === 'GET' && r.ok(),
  );
  await action();
  return ((await (await response).json()) as { id: string }).id;
};
