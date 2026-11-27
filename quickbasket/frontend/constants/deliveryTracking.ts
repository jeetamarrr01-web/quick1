function publicInteger(raw: string | undefined, name: string, fallback: number, min: number, max: number) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

export const DELIVERY_LOCATION_UPDATE_INTERVAL_MS = publicInteger(
  process.env.NEXT_PUBLIC_DELIVERY_LOCATION_UPDATE_INTERVAL_MS,
  'NEXT_PUBLIC_DELIVERY_LOCATION_UPDATE_INTERVAL_MS',
  15000,
  5000,
  300000
);
export const DELIVERY_LOCATION_MIN_DISTANCE_METERS = publicInteger(
  process.env.NEXT_PUBLIC_DELIVERY_LOCATION_MIN_DISTANCE_METERS,
  'NEXT_PUBLIC_DELIVERY_LOCATION_MIN_DISTANCE_METERS',
  50,
  5,
  1000
);
export const CUSTOMER_TRACKING_POLL_INTERVAL_MS = 10000;
