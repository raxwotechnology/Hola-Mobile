import express from 'express';
import rateLimit from 'express-rate-limit';
import { createRequire } from 'node:module';
import suiteAuth from './middleware/authMiddleware.js';
import tenantPlugin from '../../core/tenantPlugin.js';
import { currentTenantId } from '../../core/tenantContext.js';
import { protect } from '../../core/auth.js';
import { hasPermission } from '../../core/permissions.js';
import { verifyPassword } from '../../core/password.js';
import { wrap } from '../../core/errors.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import User from '../users/User.model.js';

// Loaded with a real require() so Node and the CommonJS side share one registry (a bundler/test runner would give two copies).
const require = createRequire(import.meta.url);
const registry = require('./registry.js');

// The dashboard code is CommonJS (see ./package.json) and cannot require() Cellivo's ES-module core,
// so the pieces it needs are handed over here, before any of it is loaded.
Object.assign(registry, { tenantPlugin, protect, subscriptionGuard, currentTenantId });
const dashboardRoutes = require('./index.js');

const router = express.Router();

router.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 3000, standardHeaders: true, legacyHeaders: false }));
router.use(suiteAuth.protect, subscriptionGuard);

// Managers get the same dashboard but only the areas their role grid allows; areas not listed here stay owner-only.
const AREA_MODULE = {
  admin: 'dashboard', products: 'inventory', categories: 'inventory', barcodes: 'inventory', stock: 'inventory',
  stores: 'branches', pos: 'pos', orders: 'pos', promotions: 'pos', loyalty: 'pos', 'trade-in': 'pos', reloads: 'pos',
  delivery: 'pos', returns: 'returns', repairs: 'repairs', suppliers: 'purchases', 'supplier-payments': 'purchases',
  accounts: 'finance', expenses: 'finance', finance: 'finance', hp: 'finance', hr: 'staff', letters: 'staff',
  payroll: 'payroll', overtime: 'payroll', predictions: 'reports', marketing: 'reports', 'cashier-accountability': 'cash_drawer',
};
const SHARED_AREAS = ['notifications', 'currency', 'upload', 'auth'];
const ACTION = { GET: 'view', HEAD: 'view', POST: 'create', PUT: 'edit', PATCH: 'edit', DELETE: 'delete' };
// Self-service: every employee may use their own attendance, leaves, breaks, targets, overtime and payslips.
const SELF_PATHS = [
  /^\/hr\/attendance(\/check-in|\/check-out)?$/, /^\/hr\/leaves$/, /^\/hr\/breaks(\/active|\/start|\/end)?$/,
  /^\/hr\/targets\/me$/, /^\/overtime\/my$/,
];
router.use((req, res, next) => {
  const role = req.auth?.role;
  const area = req.path.split('/')[1];
  if (role?.key === 'owner' || SHARED_AREAS.includes(area)) return next();
  if (['settings', 'stores'].includes(area) && req.method === 'GET') return next(); // shop name, currency and branch names are needed on every screen
  const own = req.path.match(/^\/(?:payroll\/history|hr\/attendance-summary)\/([^/]+)$/)?.[1];
  // An employee's attendance screen lists their own late deductions: force the filter to them (the owner/HR roles see everyone's).
  if (req.path === '/hr/attendance/late-deductions' && req.method === 'GET' && !hasPermission(role, 'staff.view')) {
    const url = new URL(req.url, 'http://x');
    url.searchParams.set('employeeId', String(req.user._id));
    req.url = url.pathname + url.search;
    return next();
  }
  // The screens pass the Cellivo user id; the HR records are kept under the employee's dashboard staff id.
  if (own && own === String(req.auth?.userId)) req.url = req.url.replace(own, String(req.user._id));
  if (SELF_PATHS.some((re) => re.test(req.path)) || (own && ['me', String(req.user?._id), String(req.auth?.userId)].includes(own))) return next();
  // Repair and POS screens list payment accounts and technicians: staff get names only, never balances, account numbers or pay details.
  const slim = { '/accounts': ['_id', 'name', 'type', 'isDefault', 'status'], '/hr/employees': ['_id', 'name', 'role'] }[req.path];
  if (slim && req.method === 'GET' && ['repairs.view', 'pos.view'].some((k) => hasPermission(role, k))) {
    const json = res.json.bind(res);
    res.json = (rows) => json(Array.isArray(rows) ? rows.map((r) => ({ ...Object.fromEntries(slim.map((k) => [k, (r.toObject?.() ?? r)[k]])), balance: 0 })) : rows);
    return next();
  }
  const mod = AREA_MODULE[area];
  if (mod && hasPermission(role, `${mod}.${ACTION[req.method] || 'edit'}`)) return next();
  res.status(403).json({ message: 'You do not have access to this section.' });
});
// Dashboard screens upload base64 images, so this API takes bigger bodies than the rest of Cellivo.
router.use(express.json({ limit: '50mb' }), express.urlencoded({ extended: true, limit: '50mb' }));

// The dashboard asks the owner to re-enter their password before sensitive actions.
router.post(
  ['/auth/verify-password', '/auth/verify-admin-password'],
  wrap(async (req, res) => {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ message: 'Password is required' });
    const user = await User.findById(req.auth.userId).select('+passwordHash');
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      res.status(401).json({ success: false, message: 'Incorrect login password' });
    }
    res.json({ success: true, message: 'Password verified successfully' });
  })
);

router.use(dashboardRoutes);

export default router;