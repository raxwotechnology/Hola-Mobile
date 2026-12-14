'use strict';
const express = require('express');

// The dashboard API: every Max Mobile admin route, mounted at the path the dashboard already calls.
// Authentication, the tenant context and the subscription check are applied once in ./suite.routes.js.
const router = express.Router();

const mounts = {
  '/accounts': require('./routes/accountRoutes'),
  '/admin': require('./routes/adminRoutes'),
  '/barcodes': require('./routes/barcodeRoutes'),
  '/cashier-accountability': require('./routes/cashierAccountabilityRoutes'),
  '/categories': require('./routes/categoryRoutes'),
  '/currency': require('./routes/currencyRoutes'),
  '/delivery': require('./routes/deliveryRoutes'),
  '/expenses': require('./routes/expenseRoutes'),
  '/finance': require('./routes/financeRoutes'),
  '/hp': require('./routes/hpRoutes'),
  '/hr': require('./routes/hrRoutes'),
  '/letters': require('./routes/letterRoutes'),
  '/loyalty': require('./routes/loyaltyRoutes'),
  '/marketing': require('./routes/marketingRoutes'),
  '/notifications': require('./routes/notificationRoutes'),
  '/orders': require('./routes/orderRoutes'),
  '/overtime': require('./routes/overtimeRoutes'),
  '/payroll': require('./routes/payrollRoutes'),
  '/pos': require('./routes/posRoutes'),
  '/predictions': require('./routes/predictionRoutes'),
  '/products': require('./routes/productRoutes'),
  '/promotions': require('./routes/promotionRoutes'),
  '/reloads': require('./routes/reloadRoutes'),
  '/repairs': require('./routes/repairRoutes'),
  '/returns': require('./routes/returnRoutes'),
  '/settings': require('./routes/settingsRoutes'),
  '/stock': require('./routes/stockRoutes'),
  '/stores': require('./routes/storeRoutes'),
  '/supplier-payments': require('./routes/supplierPaymentRoutes'),
  '/suppliers': require('./routes/supplierRoutes'),
  '/trade-in': require('./routes/tradeInRoutes'),
  '/upload': require('./routes/uploadRoutes'),
};
for (const [prefix, routes] of Object.entries(mounts)) router.use(prefix, routes);

module.exports = router;
