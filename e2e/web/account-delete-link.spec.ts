import { readFileSync } from 'node:fs';

import { expect, type Locator, type Page, test } from '@playwright/test';

import { enlargeText, layoutProblems, scrollTo } from './layout';

// The Account screen of both apps. The delete-account link (a store
// requirement, #187) is on screen next to the sign-out footer without
// scrolling, never under it, and a click opens the deletion flow. In English,
// French and Arabic, light and dark, on a phone and a small phone, and with
// larger text. On the small phone, at normal and larger text, no control
// overlaps, clips or breaks a word, and each one is a 44px target (#196).
// The test never confirms a deletion; it removes its own emulator users through
// the API at the end. Same stack as tow-flow.spec.ts.
const CUSTOMER_URL = (process.env.E2E_CUSTOMER_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const DRIVER_URL = (process.env.E2E_DRIVER_URL ?? 'http://localhost:8082').replace(/\/$/, '');
const API_URL = (process.env.E2E_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const AUTH_EMULATOR = (process.env.E2E_AUTH_EMULATOR ?? 'http://127.0.0.1:9099').replace(/\/$/, '');

const PASSWORD = 'Passw0rd!e2e';
const run = Date.now().toString(36);

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
];
const SCHEMES = ['light', 'dark'] as const;
// The names the language choices have in every language.
const LANGUAGES = { en: 'English', fr: 'Français', ar: 'العربية' } as const;
/** How much the last pass enlarges every text, like a large system font. */
const LARGE_TEXT = 1.6;

const copy = (code: string) =>
  JSON.parse(readFileSync(`apps/mobile/src/i18n/locales/${code}/account.json`, 'utf8')) as {
    title: string;
    signOut: string;
    deleteLink: string;
    delete: { confirm: string };
  };

const APPS = [
  {
    app: 'customer',
    url: CUSTOMER_URL,
    profilePath: '/me/customer-profile',
    profile: { fullName: 'Amine Trabelsi', phone: '+21622333444' },
  },
  {
    app: 'driver',
    url: DRIVER_URL,
    profilePath: '/me/driver-profile',
    profile: {
      fullName: 'Karim Ben Salah',
      phone: '+21655666777',
      truckType: 'flatbed',
      plateNumber: '123 TU 4567',
    },
  },
];

async function emulator(endpoint: string, body: object) {
  const res = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=fake-api-key`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  expect(res.status, `emulator ${endpoint}`).toBe(200);
  return (await res.json()) as { idToken: string };
}

async function api(token: string, method: string, path: string, body?: object) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.status, `${method} ${path}`).toBeLessThan(300);
}

/** The link is wholly on screen, uncovered, tappable, and below the sign-out button. */
async function expectReachable(page: Page, link: Locator, signOut: Locator, where: string) {
  await expect(link, where).toBeInViewport({ ratio: 1 });
  const box = (await link.boundingBox())!;
  const footer = (await signOut.boundingBox())!;
  expect(box.height, `${where}: touch target`).toBeGreaterThanOrEqual(44);
  expect(box.y - (footer.y + footer.height), `${where}: gap under sign-out`).toBeGreaterThanOrEqual(
    8,
  );
  // Nothing is drawn over its top or bottom edge.
  const uncovered = await link.evaluate((el) => {
    const { left, width, top, bottom } = el.getBoundingClientRect();
    return [top + 2, bottom - 2].every((y) =>
      el.contains(document.elementFromPoint(left + width / 2, y)),
    );
  });
  expect(uncovered, `${where}: uncovered`).toBe(true);
}

/** Where the lines of the email on the Account card break, as the text on each side. */
const emailBreaks = (page: Page, email: string) =>
  page.evaluate((address) => {
    const breaks: string[] = [];
    // The email may be in several text nodes, with a place to break between them.
    const shown = [...document.querySelectorAll('div, span')].filter(
      (el) => el.textContent?.replaceAll('\u200B', '') === address,
    );
    const element = shown.at(-1);
    if (!element) return ['the email is not on the screen'];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let top: number | undefined;
    let before = '';
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (let i = 0; i < node.data.length; i += 1) {
        if (node.data[i] === '\u200B') continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const y = range.getBoundingClientRect().top;
        if (top !== undefined && y > top + 2) {
          // Fine before "@" or "." and after "-"; anywhere else is inside a word.
          if (!'@.'.includes(node.data[i]!) && !before.endsWith('-')) {
            breaks.push(`${before}|${address.slice(before.length)}`);
          }
        }
        top = y;
        before += node.data[i];
      }
    }
    return breaks;
  }, email);

/** A real click at the link's centre (no scrolling into view) opens the deletion screen; then back. */
async function expectOpensDeletion(page: Page, link: Locator, confirm: string) {
  const box = (await link.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // Opened only: the confirm button is never pressed.
  await expect(page.getByRole('button', { name: confirm, exact: true })).toBeVisible();
  await page.goBack();
}

for (const { app, url, profilePath, profile } of APPS) {
  test(`${app}: the delete-account link is on screen and tappable`, async ({ browser }) => {
    test.setTimeout(5 * 60_000);
    const email = `e2e-delete-link-${app}-${run}@example.com`;
    const { idToken } = await emulator('signUp', {
      email,
      password: PASSWORD,
      returnSecureToken: true,
    });
    const context = await browser.newContext({ locale: 'en-US', viewport: SIZES[0] });
    try {
      await api(idToken, 'GET', '/me');
      await api(idToken, 'PUT', profilePath, profile);
      const page = await context.newPage();
      await page.goto(url);
      const field = (label: string) => page.locator(`[aria-label="${label}"]:visible`);
      await field('Email').fill(email, { timeout: 120_000 });
      await field('Password').fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.getByRole('button', { name: copy('en').title, exact: true }).click();

      for (const [code, languageName] of Object.entries(LANGUAGES)) {
        const text = copy(code);
        await page.getByRole('radio', { name: languageName, exact: true }).click();
        await expect(page.locator('html')).toHaveAttribute('dir', code === 'ar' ? 'rtl' : 'ltr');
        const link = page.getByRole('button', { name: text.deleteLink, exact: true });
        const signOut = page.getByRole('button', { name: text.signOut, exact: true });

        for (const scheme of SCHEMES) {
          await page.emulateMedia({ colorScheme: scheme });
          for (const size of SIZES) {
            await page.setViewportSize(size);
            const where = `${app} ${code} ${scheme} ${size.width}x${size.height}`;
            for (const edge of ['top', 'end'] as const) {
              await scrollTo(page, edge);
              await expectReachable(page, link, signOut, `${where}, scrolled to ${edge}`);
            }
            await expectOpensDeletion(page, link, text.delete.confirm);
            if (process.env.E2E_SHOTS_DIR) {
              await scrollTo(page, 'top');
              const name = `${code}-${app}-${scheme}-${size.width}x${size.height}`;
              await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png` });
            }
          }
        }

        // The small phone (still the viewport here), at normal and then larger text.
        await expect
          .poll(() => layoutProblems(page), { message: `${app} ${code} normal text` })
          .toEqual([]);
        await enlargeText(page, LARGE_TEXT);
        for (const edge of ['top', 'end'] as const) {
          await scrollTo(page, edge);
          await expectReachable(page, link, signOut, `${app} ${code} large text, ${edge}`);
        }
        await expect
          .poll(() => layoutProblems(page), { message: `${app} ${code} large text` })
          .toEqual([]);
        await expect
          .poll(() => emailBreaks(page, email), { message: `${app} ${code} email, large text` })
          .toEqual([]);
        if (process.env.E2E_SHOTS_DIR) {
          for (const edge of ['top', 'end'] as const) {
            await scrollTo(page, edge);
            const name = `${code}-${app}-large-${edge}`;
            await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png` });
          }
        }
        await expectOpensDeletion(page, link, text.delete.confirm);
        // Coming back keeps the screen mounted with the large text, so reload it.
        await page.reload();
        await page.getByRole('button', { name: text.title, exact: true }).click();
      }
    } finally {
      await context.close();
      // The emulator user goes even if the API cannot delete the account.
      try {
        await api(idToken, 'DELETE', '/me');
      } finally {
        await emulator('delete', { idToken });
      }
    }
  });
}
