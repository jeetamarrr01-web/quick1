import { Router } from 'express';
import { authorize } from '../middleware/authorize.js';
import { requireAuth } from '../middleware/auth.js';
import {
  createAddress,
  deleteAddress,
  getAccount,
  listAddresses,
  setDefaultAddress,
  updateAddress
} from '../controllers/accountController.js';

const router = Router();

router.use(requireAuth, authorize('customer'));
router.get('/', getAccount);
router.get('/addresses', listAddresses);
router.post('/addresses', createAddress);
router.patch('/addresses/:addressId', updateAddress);
router.delete('/addresses/:addressId', deleteAddress);
router.patch('/addresses/:addressId/default', setDefaultAddress);

export default router;
