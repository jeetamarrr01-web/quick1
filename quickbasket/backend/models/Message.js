import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  deliveryPartnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['customer', 'delivery'], required: true },
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clientMessageId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 36,
    match: /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i
  },
  text: { type: String, required: true, trim: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now, immutable: true },
  deliveredAt: { type: Date },
  readAt: { type: Date }
}, { versionKey: false });

messageSchema.index({ orderId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ orderId: 1, deliveryPartnerId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ recipientId: 1, readAt: 1, orderId: 1 });
messageSchema.index({ senderId: 1, clientMessageId: 1 }, { unique: true });

export default mongoose.model('Message', messageSchema);
