import { useLayoutEffect, useRef } from 'react';

/**
 * How long a button that has just appeared, or just changed what it does, ignores
 * presses: the second tap of a double tap must not do what its first did not (#236).
 *
 * 500ms is the longest of the platforms' double-tap intervals: Windows' default
 * double-click time (Android's double-tap timeout is 300ms), and what Chromium
 * ignores clicks for on a view that has just been shown. Counted from when the
 * button appears, it covers a second tap however fast the server answered the first.
 * Reading a new button and tapping it on purpose takes about as long.
 */
export const SETTLE_MS = 500;

/**
 * `onPress`, deaf for `SETTLE_MS` after the button appears and after `action`
 * changes; never, when there is no `action`. A press in that time is dropped, not
 * kept for later, and nothing about the button changes to the eye or a screen reader.
 */
export function useSettledPress(onPress: () => void, action: string | undefined): () => void {
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = Date.now();
  }, [action]);
  return () => {
    if (action !== undefined && Date.now() - since.current < SETTLE_MS) return;
    onPress();
  };
}
