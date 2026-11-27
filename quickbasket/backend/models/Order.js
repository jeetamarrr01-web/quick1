import mongoose from 'mongoose';
const deliveryAddressSchema = new mongoose.Schema({
  fullName: { type: String, trim: true },
  phone: { type: String, trim: true },
  houseFlat: { type: String, trim: true },
  street: { type: String, trim: true },
  landmark: { type: String, trim: true },
  city: { type: String, trim: true },
  state: { type: String, trim: true },
  pincode: { type: String, trim: true },
  type: { type: String, enum: ['home', 'work', 'other'] }
}, { _id: false });

const orderSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  deliveryPartner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignmentHistory: [{
    deliveryPartner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedAt: { type: Date, required: true, default: Date.now },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  }],
  customerName: { type: String, required: true }, phone: { type: String, required: true },
  address: { type: String, required: true },
  deliveryAddress: { type: deliveryAddressSchema },
  items: [{
    productId: mongoose.Schema.Types.ObjectId,
    name: String,
    image: String,
    unit: String,
    price: Number,
    quantity: Number,
    lineTotal: Number,
    stockReserved: { type: Boolean, default: false }
  }],
  subtotal: { type: Number, min: 0 },
  deliveryCharge: { type: Number, min: 0, default: 0 },
  discount: { type: Number, min: 0, default: 0 },
  total: { type: Number, required: true },
  checkoutKey: { type: String, trim: true, maxlength: 100 },
  paymentMethod: {
    type: String,
    enum: ['cash_on_delivery', 'online'],
    required: false
  },
  statusHistory: [{
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'assigned', 'picking', 'ready', 'picked_up', 'out_for_delivery', 'in_transit', 'delivered', 'cancelled'],
      required: true
    },
    changedAt: { type: Date, required: true, default: Date.now },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  }],
  deliveredAt: { type: Date },
  deliveryConfirmation: {
    method: { type: String, enum: ['recipient_acknowledgment'] },
    confirmedAt: { type: Date },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  cancelledAt: { type: Date },
  cancelledFromStatus: { type: String },
  cancellationReason: { type: String, trim: true, maxlength: 500 },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: 'pending'
  },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'assigned', 'picking', 'ready', 'picked_up', 'out_for_delivery', 'in_transit', 'delivered', 'cancelled'],
    default: 'confirmed'
  }
}, { timestamps: true });
orderSchema.index(
  { customerId: 1, checkoutKey: 1 },
  { unique: true, partialFilterExpression: { checkoutKey: { $type: 'string' } } }
);
orderSchema.index({ deliveryPartner: 1, createdAt: -1 });
export default mongoose.model('Order', orderSchema);
