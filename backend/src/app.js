import path from 'node:path';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import morgan from 'morgan';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config, assertConfig } from './core/config.js';
import connectDB from './core/db.js';
import { landingHtml } from './core/landing.js';
import { errorHandler, notFoundHandler } from './core/errors.js';
import healthRoutes from './modules/health/health.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import rolesRoutes from './modules/roles/roles.routes.js';
import branchesRoutes from './modules/branches/branches.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import customerRoutes from './modules/customers/customers.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import signupRoutes from './modules/signup/signup.routes.js';
import publicRoutes from './modules/public/public.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import posLedgerRoutes from './modules/pos/routes/ledger.routes.js';
import posSaleRoutes from './modules/pos/routes/sale.routes.js';
import posReturnRoutes from './modules/pos/routes/return.routes.js';
import posCreditRoutes from './modules/pos/routes/credit.routes.js';
import posFinanceRoutes from './modules/pos/routes/finance.routes.js';
import posLoyaltyRoutes from './modules/pos/routes/loyalty.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';
import repairRoutes from './modules/repairs/repairs.routes.js';
import publicRepairRoutes from './modules/repairs/public.routes.js';
import inventoryRoutes from './modules/inventory/routes/inventory.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import staffRoutes from './modules/staff/staff.routes.js';
import attendanceRoutes from './modules/attendance/attendance.routes.js';
import leavesRoutes from './modules/attendance/leaves.routes.js';
import payrollRoutes from './modules/payroll/payroll.routes.js';
import documentsRoutes from './modules/documents/documents.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import deliveryRoutes from './modules/delivery/delivery.routes.js';
import warrantyRoutes from './modules/warranty/warranty.routes.js';
import kokoRoutes from './modules/pos/routes/koko.routes.js';
import hpRoutes from './modules/pos/routes/hp.routes.js';
import promotionsRoutes from './modules/promotions/promotions.routes.js';
import reloadsRoutes from './modules/reloads/reloads.routes.js';
import commerceConfigRoutes from './modules/pos/routes/commerceConfig.routes.js';
import posConfigRoutes from './modules/pos/routes/config.routes.js';
import posOrderRoutes from './modules/pos/routes/order.routes.js';
import posVoucherRoutes from './modules/pos/routes/voucher.routes.js';
import posReloadRoutes from './modules/pos/routes/reload.routes.js';
import posWarrantyRoutes, { publicRouter as warrantyPublicRouter } from './modules/pos/routes/warranty.routes.js';
import suiteRoutes from './modules/suite/suite.routes.mjs';

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  // Admin dashboard API: mounted before the global 100kb body parser because it authenticates first, then takes larger bodies.
  app.use('/api/suite', suiteRoutes);
  app.use('/uploads', express.static(path.resolve('uploads')));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  if (config.isDev) app.use(morgan('dev'));

  var index = {
    message: 'Cellivo API is running',
    version: '1.0.0',
    endpoints: {
      health: '/api/health', auth: '/api/auth', users: '/api/users', roles: '/api/roles',
      branches: '/api/branches', audit: '/api/audit', customers: '/api/customers',
      billing: '/api/billing', signup: '/api/signup', public: '/api/public', admin: '/api/admin',
      notifications: '/api/notifications', repairs: '/api/repairs', inventory: '/api/inventory',
      dashboard: '/api/dashboard', staff: '/api/staff', attendance: '/api/attendance', leaves: '/api/leaves',
      payroll: '/api/payroll', documents: '/api/documents',
      suite: '/api/suite',
    },
  };
  app.get('/', (req, res) => (req.accepts(['json', 'html']) === 'html' ? res.send(landingHtml(index)) : res.json(index)));

  app.use('/api/health', healthRoutes);
  app.use(
    '/api/auth',
    rateLimit({ windowMs: 15 * 60 * 1000, limit: config.authRateLimitMax, standardHeaders: true, legacyHeaders: false }),
    authRoutes
  );
  app.use('/api/users', usersRoutes);
  app.use('/api/roles', rolesRoutes);
  app.use('/api/branches', branchesRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/signup', signupRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/repairs', repairRoutes);
  app.use('/api/public/repairs', publicRepairRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/admin', rateLimit({ windowMs: 15 * 60 * 1000, limit: config.authRateLimitMax, standardHeaders: true, legacyHeaders: false }), adminRoutes);
  app.use('/api/pos/ledger', posLedgerRoutes);
  app.use('/api/pos/sales', posSaleRoutes);
  app.use('/api/pos/returns', posReturnRoutes);
  app.use('/api/pos/credit', posCreditRoutes);
  app.use('/api/pos/finance', posFinanceRoutes);
  app.use('/api/pos/loyalty', posLoyaltyRoutes);
  app.use('/api/pos', posSaleRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/leaves', leavesRoutes);
  app.use('/api/payroll', payrollRoutes);
  app.use('/api/documents', documentsRoutes);
  app.use('/api/orders', ordersRoutes);
  app.use('/api/delivery', deliveryRoutes);
  app.use('/api/warranty', warrantyRoutes);
  app.use('/api/koko', kokoRoutes);
  app.use('/api/hp', hpRoutes);
  app.use('/api/promotions', promotionsRoutes);
  app.use('/api/reloads', reloadsRoutes);
  app.use('/api/commerce-config', commerceConfigRoutes);
  app.use('/api/pos/config', posConfigRoutes);
  app.use('/api/pos/orders', posOrderRoutes);
  app.use('/api/pos/koko', kokoRoutes);
  app.use('/api/pos/vouchers', posVoucherRoutes);
  app.use('/api/pos/reloads', posReloadRoutes);
  app.use('/api/pos/warranty', posWarrantyRoutes);
  app.use('/api/public/warranty', warrantyPublicRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Vercel entry (default export). No listen() and no setInterval jobs: they cannot run serverless.
// shortcut: billing / held-cart jobs don't run on Vercel, move them to Vercel Cron when needed.
const app = createApp();
let ready;

export default async function handler(req, res) {
  try {
    assertConfig();
    if (mongoose.connection.readyState == 0) ready = undefined; // connection dropped while the instance was idle
    ready ??= connectDB().catch((e) => { ready = undefined; throw e; });
    await ready;
  } catch (err) {
    console.error(err.message);
    return res.status(500).json({ message: 'Server not configured' });
  }
  return app(req, res);
}
