const configuredDeliveryCharge = process.env.DELIVERY_CHARGE;
export const DELIVERY_CHARGE = configuredDeliveryCharge === undefined ? 0 : Number(configuredDeliveryCharge);

if (!Number.isFinite(DELIVERY_CHARGE) || DELIVERY_CHARGE < 0) {
  throw new Error('DELIVERY_CHARGE must be a non-negative number.');
}

export function effectiveProductPrice(product) {
  return product.discountPrice ?? product.price;
}
