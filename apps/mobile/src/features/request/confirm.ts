import { confirmDestructive } from '@/ui/confirmDestructive';

import { keepTogether } from '@/ui/lineBreaks';

import { requestStrings as t } from './strings';

/** Asks whether to throw the half-entered request away. Resolves true to discard. */
export function confirmDiscard(): Promise<boolean> {
  return confirmDestructive(t.discardTitle, t.discardMessage, t.keepEditing, t.discard);
}

/** Asks whether to take a driver's offer, showing the fare. Resolves true to accept. */
export function confirmAccept(driverName: string, fare: number): Promise<boolean> {
  return confirmDestructive(
    t.acceptTitle,
    keepTogether(t.acceptMessage(driverName, fare)),
    t.notNow,
    t.accept,
    'default',
  );
}

/** Asks whether to cancel the request. Resolves true to cancel it. */
export function confirmCancel(): Promise<boolean> {
  return confirmDestructive(t.cancelTitle, t.cancelMessage, t.keepRequest, t.cancelRequest);
}
