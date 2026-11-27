import mongoose from 'mongoose';

const cartItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, required: true, min: 1, max: 50, validate: Number.isInteger },
  name: { type: String, required: true, trim: true },
  image: { type: String, trim: true, default: '' },
  unit: { type: String, trim: true, default: '' }
});

const cartSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  items: { type: [cartItemSchema], default: [] }
}, { timestamps: true });

export default mongoose.model('Cart', cartSchema);
