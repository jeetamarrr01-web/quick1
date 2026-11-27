import mongoose from 'mongoose';

const addressSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  phone: { type: String, required: true, trim: true, match: /^[6-9]\d{9}$/ },
  houseFlat: { type: String, required: true, trim: true, maxlength: 120 },
  street: { type: String, required: true, trim: true, maxlength: 160 },
  landmark: { type: String, trim: true, maxlength: 120, default: '' },
  city: { type: String, required: true, trim: true, maxlength: 80 },
  state: { type: String, required: true, trim: true, maxlength: 80 },
  pincode: { type: String, required: true, trim: true, match: /^[1-9]\d{5}$/ },
  type: { type: String, enum: ['home', 'work', 'other'], default: 'home', required: true },
  isDefault: { type: Boolean, default: false }
}, { timestamps: true });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'admin', 'delivery'], default: 'customer', required: true },
  phone: { type: String, trim: true, maxlength: 20, default: '' },
  avatar: { type: String, trim: true, maxlength: 2048, default: '' },
  isActive: { type: Boolean, default: true },
  isEmailVerified: { type: Boolean, default: false },
  sessionVersion: { type: Number, default: 0, select: false },
  addresses: { type: [addressSchema], default: [] }
}, { timestamps: true });

userSchema.set('toJSON', {
  transform(_document, value) {
    delete value.passwordHash;
    delete value.sessionVersion;
    delete value.__v;
    return value;
  }
});

export default mongoose.model('User', userSchema);
