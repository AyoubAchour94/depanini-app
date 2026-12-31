// The made-up trip both apps show in the store pictures: one breakdown in the
// centre of Tunis, towed to La Marsa for 85 TND. No real person, phone number or
// plate: names are a first name and an initial, the phone number is one no
// network can assign and no plate is sent. Distances and fares come from the
// shared fare rules, so the two apps agree with each other and with the API.
import {
  estimateRoadDistanceM,
  etaMinutes,
  fareBounds,
  suggestFare,
} from '../../../packages/shared/src/fare';
import { SHOT_LOCALE } from '../shotLocale';

/** When the pictures pretend to be taken: a weekday morning, so no timestamp reads as 3 a.m. */
export const SHOT_TIME = '2026-12-16T10:35:00+01:00';

/**
 * The one trip's timeline, the same on every screen of both apps: the truck is
 * three minutes from the pickup, and the tow takes half an hour.
 */
const story = (time: string) => new Date(`2026-12-16T${time}:00+01:00`).toISOString();
const TIMES = {
  createdAt: story('10:34'),
  assignedAt: story('10:36'),
  enRouteAt: story('10:37'),
  arrivedAt: story('10:40'),
  towingAt: story('10:46'),
  completedAt: story('11:16'),
};

const arabic = SHOT_LOCALE === 'ar';
const text = <T>(fr: T, ar: T) => (arabic ? ar : fr);

export const NAMES = {
  customer: text('Amine T.', 'أمين ت.'),
  driver: text('Sami B.', 'سامي ب.'),
  second: text('Karim M.', 'كريم م.'),
  third: text('Nizar H.', 'نزار ح.'),
};
export const NOTE = text('La voiture ne démarre plus', 'السيارة لا تشتغل');
/** Well formed for the API, but Tunisian numbers never start with 0. */
export const PHONE = '+21600000000';

export const PICKUP = {
  latitude: 36.8002,
  longitude: 10.1847,
  address: 'Avenue Habib Bourguiba 42, 1001 Tunis, Tunisie',
};
export const DROPOFF = {
  latitude: 36.88,
  longitude: 10.3255,
  address: 'Avenue Taïeb Mhiri 18, 2078 La Marsa, Tunisie',
};
/** Where the truck is: a kilometre or two north of the pickup. */
export const TRUCK = { latitude: 36.8137, longitude: 10.1815 };
/** Where it is on the way to the drop-off. */
export const TOWING_AT = { latitude: 36.8489, longitude: 10.2432 };

export const DISTANCE_M = estimateRoadDistanceM(PICKUP, DROPOFF);
export const SUGGESTED = suggestFare(DISTANCE_M, 'car');
/** What the customer offers, and what is agreed. */
export const FARE = SUGGESTED + 5;
export const BOUNDS = fareBounds(SUGGESTED);
const TO_PICKUP_M = estimateRoadDistanceM(TRUCK, PICKUP);
export const ETA_MIN = etaMinutes(TO_PICKUP_M);

export const USER_ID = '0b5c1d2e-3f4a-4b6c-8d7e-9f0a1b2c3d4e';
export const TRIP_ID = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
const RECEIPT_NO = 'DPN-2026-000123';
const DRIVER_CARD = {
  fullName: NAMES.driver,
  truckType: 'flatbed',
  phone: PHONE,
  plateNumber: null,
};

/** Every time is relative to `now`, the page's (shifted) clock. */
export function scenario(now: () => number) {
  const at = (minutes: number) => new Date(now() + minutes * 60_000).toISOString();
  const request = () => ({
    id: TRIP_ID,
    pickup: PICKUP,
    dropoff: DROPOFF,
    vehicleType: 'car',
    problemType: 'breakdown',
    note: NOTE,
    distanceM: DISTANCE_M,
    suggestedFare: SUGGESTED,
    proposedFare: FARE,
    createdAt: TIMES.createdAt,
  });
  const open = () => ({ ...request(), status: 'open', expiresAt: at(13) });
  const assigned = () => ({
    ...request(),
    status: 'assigned',
    expiresAt: at(12),
    agreedFare: FARE,
    assignedAt: TIMES.assignedAt,
    enRouteAt: TIMES.enRouteAt,
  });
  const enRoute = () => ({
    ...assigned(),
    tripStage: 'en_route',
    driver: DRIVER_CARD,
    driverLocation: { ...TRUCK, updatedAt: at(0) },
    etaMin: ETA_MIN,
  });
  const { createdAt: _created, ...stageTimes } = TIMES;
  const completed = () => ({
    ...request(),
    ...stageTimes,
    status: 'completed',
    expiresAt: at(-1),
    agreedFare: FARE,
    driver: { ...DRIVER_CARD, phone: null },
    payment: { status: 'customer_confirmed', amountTnd: FARE, receiptNo: RECEIPT_NO },
  });
  const receipt = () => ({
    receiptNo: RECEIPT_NO,
    ...stageTimes,
    pickup: PICKUP,
    dropoff: DROPOFF,
    distanceM: DISTANCE_M,
    vehicleType: 'car',
    problemType: 'breakdown',
    agreedFare: FARE,
    method: 'cash',
    driver: { fullName: NAMES.driver, truckType: 'flatbed' },
    customer: { fullName: NAMES.customer },
  });

  const offer = (
    n: number,
    fullName: string,
    truckType: string,
    fare: number,
    distanceToPickupM: number,
    rating: { average: number; count: number },
  ) => ({
    id: `00000000-0000-4000-8000-0000000000a${n}`,
    requestId: TRIP_ID,
    fare,
    etaMin: etaMinutes(distanceToPickupM),
    distanceToPickupM,
    status: 'pending',
    expiresAt: at(3),
    createdAt: at(0),
    driver: { fullName, truckType, rating },
  });
  // Lowest fare first, as the API sends them.
  const offers = () => [
    offer(1, NAMES.driver, 'flatbed', FARE, TO_PICKUP_M, { average: 4.8, count: 37 }),
    offer(2, NAMES.second, 'flatbed', FARE + 5, 3_100, { average: 4.9, count: 112 }),
    offer(3, NAMES.third, 'wheel_lift', FARE + 10, 4_800, { average: 4.6, count: 18 }),
  ];

  const nearby = (
    n: number,
    pickup: typeof PICKUP,
    dropoff: typeof PICKUP,
    vehicleType: 'car' | 'suv_van' | 'motorcycle',
    problemType: string,
    note: string | null,
    rating: { average: number; count: number },
  ) => {
    const distanceM = estimateRoadDistanceM(pickup, dropoff);
    const suggestedFare = suggestFare(distanceM, vehicleType);
    const bounds = fareBounds(suggestedFare);
    return {
      id: n === 1 ? TRIP_ID : `00000000-0000-4000-8000-00000000000${n}`,
      pickup,
      dropoff,
      vehicleType,
      problemType,
      note,
      distanceM,
      suggestedFare,
      proposedFare: suggestedFare + 5,
      minFare: bounds.min,
      maxFare: bounds.max,
      expiresAt: at(14 - n),
      distanceToPickupM: estimateRoadDistanceM(TRUCK, pickup),
      myOffer: null,
      customer: { rating },
    };
  };
  const place = (address: string, latitude: number, longitude: number) => ({
    address,
    latitude,
    longitude,
  });
  const nearbyRequests = () => [
    nearby(1, PICKUP, DROPOFF, 'car', 'breakdown', NOTE, { average: 4.8, count: 12 }),
    nearby(
      2,
      place('Rue du Lac Biwa, 1053 Les Berges du Lac, Tunisie', 36.8327, 10.2334),
      place('Avenue de la République, 2080 Ariana, Tunisie', 36.8625, 10.1956),
      'suv_van',
      'flat_tire',
      null,
      { average: 4.7, count: 6 },
    ),
    nearby(
      3,
      place('Avenue de Carthage, 2013 Ben Arous, Tunisie', 36.7531, 10.2189),
      place('Rue de Marseille, 1000 Tunis, Tunisie', 36.7989, 10.1802),
      'motorcycle',
      'battery',
      null,
      { average: 4.9, count: 23 },
    ),
  ];

  // Towing: the vehicle is loaded, so the sheet has no "why are you cancelling?" part.
  const job = () => ({
    ...assigned(),
    arrivedAt: TIMES.arrivedAt,
    towingAt: TIMES.towingAt,
    tripStage: 'towing',
    customer: { fullName: NAMES.customer, phone: PHONE },
  });

  return {
    at,
    open,
    enRoute,
    completed,
    receipt,
    offers,
    nearbyRequests,
    job,
    // Today's three trips include this one; the longer periods include today.
    earnings: {
      today: { trips: 3, totalTnd: 3 * FARE - 15 },
      week: { trips: 11, totalTnd: 915 },
      month: { trips: 42, totalTnd: 3_480 },
    },
  };
}
