import mongoose from 'mongoose';

const ADDRESS_FIELDS = [
  'fullName', 'phone', 'houseFlat', 'street', 'landmark',
  'city', 'state', 'pincode', 'type', 'isDefault'
];
const REQUIRED_ADDRESS_FIELDS = ['fullName', 'phone', 'houseFlat', 'street', 'city', 'state', 'pincode'];
const ADDRESS_TYPES = ['home', 'work', 'other'];

function validateAddressInput(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const fields = Object.keys(body);
  if (!fields.length || fields.some((field) => !ADDRESS_FIELDS.includes(field))) return false;
  if (!partial && REQUIRED_ADDRESS_FIELDS.some((field) => !Object.hasOwn(body, field))) return false;
  if (partial && REQUIRED_ADDRESS_FIELDS.some((field) => Object.hasOwn(body, field) && body[field] === '')) return false;

  const stringRules = [
    ['fullName', 2, 80],
    ['houseFlat', 1, 120],
    ['street', 1, 160],
    ['landmark', 0, 120],
    ['city', 1, 80],
    ['state', 1, 80]
  ];
  for (const [field, min, max] of stringRules) {
    if ((!partial && REQUIRED_ADDRESS_FIELDS.includes(field)) || Object.hasOwn(body, field)) {
      if (typeof body[field] !== 'string' || body[field].trim().length < min || body[field].trim().length > max) return false;
    }
  }
  if ((!partial && Object.hasOwn(body, 'phone')) || Object.hasOwn(body, 'phone')) {
    if (typeof body.phone !== 'string' || !/^[6-9]\d{9}$/.test(body.phone.trim())) return false;
  }
  if ((!partial && Object.hasOwn(body, 'pincode')) || Object.hasOwn(body, 'pincode')) {
    if (typeof body.pincode !== 'string' || !/^[1-9]\d{5}$/.test(body.pincode.trim())) return false;
  }
  if (Object.hasOwn(body, 'type') && !ADDRESS_TYPES.includes(body.type)) return false;
  if (Object.hasOwn(body, 'isDefault') && typeof body.isDefault !== 'boolean') return false;
  return true;
}

function normalizeAddress(body) {
  const address = {};
  for (const field of ADDRESS_FIELDS) {
    if (!Object.hasOwn(body, field)) continue;
    address[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  }
  return address;
}

function selectDefaultAddress(user, address) {
  for (const savedAddress of user.addresses) {
    savedAddress.isDefault = savedAddress._id.equals(address._id);
  }
}

export function formatDeliveryAddress(address) {
  return [
    address.houseFlat,
    address.street,
    address.landmark,
    `${address.city}, ${address.state} ${address.pincode}`
  ].filter(Boolean).join(', ');
}

export function getAccount(req, res) {
  const user = req.authUser;
  return res.json({
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      avatar: user.avatar,
      isActive: user.isActive,
      isEmailVerified: user.isEmailVerified,
      createdAt: user.createdAt
    },
    addresses: user.addresses
  });
}

export function listAddresses(req, res) {
  const addresses = [...req.authUser.addresses].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
  return res.json({ addresses });
}

export async function createAddress(req, res, next) {
  try {
    if (!validateAddressInput(req.body)) {
      return res.status(400).json({ message: 'Provide a valid delivery address, Indian mobile number, and six-digit pincode.' });
    }
    const user = req.authUser;
    const address = user.addresses.create(normalizeAddress(req.body));
    user.addresses.push(address);
    if (req.body.isDefault === true || user.addresses.length === 1) selectDefaultAddress(user, address);
    await user.save();
    return res.status(201).json({ address: user.addresses.id(address._id) });
  } catch (error) {
    return next(error);
  }
}

export async function updateAddress(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.addressId)) {
      return res.status(400).json({ message: 'Invalid address ID.' });
    }
    if (!validateAddressInput(req.body, true)) {
      return res.status(400).json({ message: 'Invalid delivery address data.' });
    }
    const user = req.authUser;
    const address = user.addresses.id(req.params.addressId);
    if (!address) return res.status(404).json({ message: 'Address not found.' });
    if (address.isDefault && req.body.isDefault === false) {
      return res.status(400).json({ message: 'Choose another default address before removing this one as default.' });
    }

    Object.assign(address, normalizeAddress(req.body));
    if (req.body.isDefault === true) selectDefaultAddress(user, address);
    await user.save();
    return res.json({ address });
  } catch (error) {
    return next(error);
  }
}

export async function deleteAddress(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.addressId)) {
      return res.status(400).json({ message: 'Invalid address ID.' });
    }
    const user = req.authUser;
    const address = user.addresses.id(req.params.addressId);
    if (!address) return res.status(404).json({ message: 'Address not found.' });
    const wasDefault = address.isDefault;
    user.addresses.pull({ _id: address._id });
    if (wasDefault && user.addresses.length) {
      const nextDefault = user.addresses.reduce((latest, candidate) =>
        new Date(candidate.createdAt || 0) > new Date(latest.createdAt || 0) ? candidate : latest
      );
      selectDefaultAddress(user, nextDefault);
    }
    await user.save();
    return res.json({ message: 'Address deleted.', addresses: user.addresses });
  } catch (error) {
    return next(error);
  }
}

export async function setDefaultAddress(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.addressId)) {
      return res.status(400).json({ message: 'Invalid address ID.' });
    }
    if (Object.keys(req.body).length) {
      return res.status(400).json({ message: 'No address fields may be changed while setting a default.' });
    }
    const user = req.authUser;
    const address = user.addresses.id(req.params.addressId);
    if (!address) return res.status(404).json({ message: 'Address not found.' });
    selectDefaultAddress(user, address);
    await user.save();
    return res.json({ address });
  } catch (error) {
    return next(error);
  }
}
