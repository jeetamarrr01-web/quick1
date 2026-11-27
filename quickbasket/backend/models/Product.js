import mongoose from 'mongoose';
const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  price: { type: Number, required: true, min: 0 },
  discountPrice: { type: Number, min: 0 },
  mrp: { type: Number, min: 0 },
  brand: { type: String, trim: true, maxlength: 100, default: '' },
  unit: { type: String, trim: true, maxlength: 40 },
  image: { type: String, trim: true, maxlength: 2048 },
  badge: { type: String, trim: true, maxlength: 40 },
  stockQuantity: { type: Number, min: 0, validate: Number.isInteger },
  inStock: { type: Boolean, default: true }
}, { timestamps: true });

productSchema.pre('validate', function validateDiscount(next) {
  if (this.discountPrice !== undefined && this.discountPrice > this.price) {
    this.invalidate('discountPrice', 'Discount price cannot exceed the regular price.');
  }
  next();
});

export default mongoose.model('Product', productSchema);
