import { type DriverProfile, TRUCK_TYPES, type TruckType } from '@depanini/shared';

import type { TFunction } from 'i18next';

// These take `t` rather than read the active language themselves: the React
// Compiler only redoes a call when an argument changes, so a component would
// otherwise keep the old language's text after a switch.

/** The truck type as text, e.g. "Wheel-lift". */
export const truckTypeLabel = (t: TFunction, type: TruckType) => t(`common:truckTypes.${type}`);

/** The truck in one line, e.g. "Flatbed · 123 TU 4567". */
export const describeTruck = (t: TFunction, { truckType, plateNumber }: DriverProfile) =>
  t('common:truckLine', { truck: truckTypeLabel(t, truckType), plate: plateNumber });

/** The truck types as choices for a form, in `TRUCK_TYPES` order. */
export const truckTypeOptions = (t: TFunction) =>
  TRUCK_TYPES.map((value) => ({ value, label: truckTypeLabel(t, value) }));
