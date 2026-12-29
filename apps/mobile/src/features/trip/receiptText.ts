import type { Receipt } from '@depanini/shared';
import type { TFunction } from 'i18next';

import { requestStrings } from '@/features/request/strings';
import { truckTypeLabel } from '@/features/profile/truck-types';
import { currentLanguage, translate } from '@/i18n';
import { formatDateTime, formatKilometres, formatMoney } from '@/i18n/format';

/** The vehicle and problem in one line, e.g. "Car · Battery". */
export const vehicleSummary = (
  strings: typeof requestStrings,
  receipt: Pick<Receipt, 'vehicleType' | 'problemType'>,
) =>
  strings.vehicleAndProblem(
    strings.vehicleOptions[receipt.vehicleType],
    strings.problemOptions[receipt.problemType],
  );

/** A person with their truck, e.g. "Sami Trabelsi (Wheel-lift)". */
export const driverWithTruck = (t: TFunction, driver: Receipt['driver']) =>
  t('trip:driverWithTruck', { name: driver.fullName, truck: truckTypeLabel(t, driver.truckType) });

/**
 * The receipt as plain text for sharing. Only what the receipt carries: it has
 * no phone number and no plate, so neither can end up in a shared message.
 */
export function formatReceiptText(receipt: Receipt): string {
  const language = currentLanguage();
  // Receipts are dated in Tunisian time; English uses the day-month-year order of the shared text.
  const completed = formatDateTime(
    receipt.completedAt,
    language === 'en' ? 'en-GB' : language,
    'Africa/Tunis',
  );
  const line = (key: string, value: string) => translate(`trip:receiptText.${key}`, { value });
  return [
    translate('trip:receiptText.title'),
    line('number', receipt.receiptNo),
    line('date', completed),
    line('from', receipt.pickup.address),
    line('to', receipt.dropoff.address),
    line('vehicle', vehicleSummary(requestStrings, receipt)),
    line('distance', formatKilometres(receipt.distanceM)),
    line('driver', driverWithTruck(translate, receipt.driver)),
    line('customer', receipt.customer.fullName),
    line('paid', formatMoney(receipt.agreedFare)),
  ].join('\n');
}
