import { readFileSync } from 'node:fs';

import { expect, type Locator, type Page, test } from '@playwright/test';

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

/** Scrolls every scrolling area of the page to its top or its end. */
const scrollTo = (page: Page, edge: 'top' | 'end') =>
  page.evaluate((to) => {
    for (const el of document.querySelectorAll('*')) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowY)) {
        el.scrollTop = to === 'end' ? el.scrollHeight : 0;
      }
    }
  }, edge);

/** Enlarges every text on the page; React Native Web sizes text in px, so zooming is not enough. */
const enlargeText = (page: Page, factor: number) =>
  page.evaluate((by) => {
    const texts = [...document.querySelectorAll<HTMLElement>('div, span')].filter((el) =>
      [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE),
    );
    const sizes = texts.map((el) => {
      const style = getComputedStyle(el);
      return [parseFloat(style.fontSize), parseFloat(style.lineHeight)] as const;
    });
    texts.forEach((el, i) => {
      el.style.fontSize = `${sizes[i]![0] * by}px`;
      el.style.lineHeight = `${sizes[i]![1] * by}px`;
    });
  }, factor);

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

/**
 * What is wrong with the layout of the Account screen, empty when nothing is:
 * every control at least 44px and tappable, no text outside its control or the
 * screen, no word broken across lines in a control, nothing on top of anything.
 */
const layoutProblems = (signOut: Locator) =>
  signOut.evaluate((button) => {
    let screen = button.parentElement!;
    while (!screen.querySelector('[role="radiogroup"]')) screen = screen.parentElement!;

    const scrollerOf = (el: Element) => {
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
      }
      return null;
    };
    const overlap = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const inside = (inner: DOMRect, outer: DOMRect) =>
      inner.left >= outer.left - 1 &&
      inner.right <= outer.right + 1 &&
      inner.top >= outer.top - 1 &&
      inner.bottom <= outer.bottom + 1;
    /** The boxes of a piece of a text node, one per line it is on. */
    const rectsOf = (node: Node, start: number, end: number) => {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      return [...range.getClientRects()].filter((r) => r.width > 0);
    };
    const textNodes = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      return nodes.filter((node) => node.data.trim());
    };

    const problems: string[] = [];
    const controls = [
      ...screen.querySelectorAll<HTMLElement>('[role="button"], [role="radio"], [role="link"]'),
    ];
    for (const control of controls) {
      const name = control.textContent;
      control.scrollIntoView({ block: 'center' });
      const box = control.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) {
        problems.push(`"${name}": ${box.width}x${box.height} is under 44px`);
      }
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!control.contains(hit)) problems.push(`"${name}": its centre is covered`);
      for (const node of textNodes(control)) {
        for (const word of node.data.matchAll(/\S+/g)) {
          const rects = rectsOf(node, word.index, word.index + word[0].length);
          if (rects.some((r) => Math.abs(r.top - rects[0]!.top) > 2)) {
            problems.push(`"${name}": the word "${word[0]}" is broken`);
          }
        }
        if (!rectsOf(node, 0, node.length).every((r) => inside(r, box))) {
          problems.push(`"${name}": its text sticks out`);
        }
      }
    }

    // Overlaps, among what scrolls together (the pinned footer has no scroller).
    // Glyph boxes can be taller than their line (Arabic fonts), so top and bottom are the element's.
    const texts = textNodes(screen).map((node) => {
      const el = node.parentElement!;
      const { top, bottom } = el.getBoundingClientRect();
      const rects = rectsOf(node, 0, node.length).map((r) => {
        const y = Math.max(r.top, top);
        return new DOMRect(r.x, y, r.width, Math.min(r.bottom, bottom) - y);
      });
      return { name: node.data, el, rects };
    });
    for (const [i, a] of controls.entries()) {
      for (const b of controls.slice(i + 1)) {
        if (scrollerOf(a) !== scrollerOf(b)) continue;
        if (overlap(a.getBoundingClientRect(), b.getBoundingClientRect())) {
          problems.push(`"${a.textContent}" overlaps "${b.textContent}"`);
        }
      }
    }
    for (const [i, a] of texts.entries()) {
      if (a.rects.some((r) => r.left < -0.5 || r.right > window.innerWidth + 0.5)) {
        problems.push(`"${a.name}" runs off the screen`);
      }
      for (const b of texts.slice(i + 1)) {
        if (scrollerOf(a.el) !== scrollerOf(b.el)) continue;
        if (a.rects.some((r) => b.rects.some((other) => overlap(r, other)))) {
          problems.push(`text "${a.name}" overlaps "${b.name}"`);
        }
      }
    }
    return problems;
  });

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
          .poll(() => layoutProblems(signOut), { message: `${app} ${code} normal text` })
          .toEqual([]);
        await enlargeText(page, LARGE_TEXT);
        for (const edge of ['top', 'end'] as const) {
          await scrollTo(page, edge);
          await expectReachable(page, link, signOut, `${app} ${code} large text, ${edge}`);
        }
        await expect
          .poll(() => layoutProblems(signOut), { message: `${app} ${code} large text` })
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
