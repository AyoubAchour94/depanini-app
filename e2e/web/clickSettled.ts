import type { Locator } from '@playwright/test';

/** Longer than the apps ignore a button that has just appeared (#236). */
const SETTLE_MS = 600;

/**
 * Clicks a button as someone who has seen it: one that has just turned up, or just changed
 * what it does, ignores presses for a moment, which Playwright would not wait out by itself.
 */
export async function clickSettled(target: Locator) {
  await target.waitFor();
  await target.page().waitForTimeout(SETTLE_MS);
  await target.click();
}
