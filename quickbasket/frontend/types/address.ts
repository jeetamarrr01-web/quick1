export type AddressType = 'home' | 'work' | 'other';

export type DeliveryAddress = {
  _id: string;
  fullName: string;
  phone: string;
  houseFlat: string;
  street: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  type: AddressType;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AddressInput = Omit<DeliveryAddress, '_id' | 'isDefault' | 'createdAt' | 'updatedAt'> & {
  isDefault?: boolean;
};
