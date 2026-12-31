import { fireEvent } from '@testing-library/react-native';

import { SETTLE_MS } from '@/ui/useSettledPress';

/**
 * Presses a button as someone who means to: after the moment in which one that has just
 * appeared ignores presses (`useSettledPress`). Only the press sees the later clock, so
 * it works with real and fake timers alike and nothing else moves.
 */
export async function pressSettled(element: Parameters<typeof fireEvent.press>[0]) {
  const later = Date.now() + SETTLE_MS;
  const clock = jest.spyOn(Date, 'now').mockReturnValue(later);
  try {
    await fireEvent.press(element);
  } finally {
    clock.mockRestore();
  }
}
