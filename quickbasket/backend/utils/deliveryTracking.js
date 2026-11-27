import DeliveryLocation from '../models/DeliveryLocation.js';

function positiveInteger(value, name, fallback, min, max) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

export const DELIVERY_LOCATION_UPDATE_INTERVAL_MS = positiveInteger(
  process.env.DELIVERY_LOCATION_UPDATE_INTERVAL_MS,
  'DELIVERY_LOCATION_UPDATE_INTERVAL_MS',
  15000,
  5000,
  300000
);
export const DELIVERY_LOCATION_MIN_DISTANCE_METERS = positiveInteger(
  process.env.DELIVERY_LOCATION_MIN_DISTANCE_METERS,
  'DELIVERY_LOCATION_MIN_DISTANCE_METERS',
  50,
  5,
  1000
);
export const DELIVERY_LOCATION_RETENTION_MINUTES = positiveInteger(
  process.env.DELIVERY_LOCATION_RETENTION_MINUTES,
  'DELIVERY_LOCATION_RETENTION_MINUTES',
  15,
  5,
  60
);
export const DELIVERY_LOCATION_ACTIVE_STATUSES = ['picked_up', 'out_for_delivery', 'in_transit'];

export function distanceInMeters(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDifference = radians(second.latitude - first.latitude);
  const longitudeDifference = radians(second.longitude - first.longitude);
  const latitude1 = radians(first.latitude);
  const latitude2 = radians(second.latitude);
  const haversine = Math.min(1, Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(longitudeDifference / 2) ** 2);
  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export async function clearDeliveryLocation(orderId, deliveryPartnerId) {
  const filter = { orderId };
  if (deliveryPartnerId) filter.deliveryPartnerId = deliveryPartnerId;
  await DeliveryLocation.deleteOne(filter);
}

export async function clearDeliveryLocationsForPartner(deliveryPartnerId) {
  await DeliveryLocation.deleteMany({ deliveryPartnerId });
}
