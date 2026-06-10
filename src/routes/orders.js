const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { getOrders, getOrderById, cancelOrder } = require('../controllers/orderController');

router.get('/', auth, getOrders);
router.get('/:id', auth, getOrderById);
router.post('/:id/cancel', auth, cancelOrder);

module.exports = router;
