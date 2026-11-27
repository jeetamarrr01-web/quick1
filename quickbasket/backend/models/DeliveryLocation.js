import mongoose from 'mongoose';

const deliveryLocationSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deliveryPartnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  recordedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  active: { type: Boolean, default: true, required: true }
}, { timestamps: true });

deliveryLocationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('DeliveryLocation', deliveryLocationSchema);
