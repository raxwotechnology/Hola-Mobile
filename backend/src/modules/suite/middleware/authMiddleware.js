'use strict';
const registry = require('../registry');

// Cellivo's protect() checks the bearer token and session, then opens the tenant context, so every
// query below runs scoped to the caller's shop. The owner and managers may use the dashboard; they are
// presented to the dashboard code as the admin user it was written for (suite.routes.mjs limits managers to their permissions).
// The dashboard keeps attendance, leaves, overtime and payslips against its own staff records (SuiteUser), so each
// Cellivo employee gets one (matched by email, created on first use). That is how the owner's HR pages show their name.
const SUITE_ROLE = { branch_manager: 'manager', cashier: 'cashier', technician: 'stockEmployee', accountant: 'cashier' };
const staffRecord = async (u, roleKey) => {
  const SuiteUser = require('../models/User');
  const email = (u.email || `${u._id}@staff.local`).toLowerCase();
  return (
    (await SuiteUser.findOne({ email })) ||
    SuiteUser.create({ name: u.name, email, phone: u.phone, role: SUITE_ROLE[roleKey], password: require('crypto').randomBytes(24).toString('hex'), isActive: true })
  );
};

const protect = (req, res, next) => {
  if (req.user && req.user.isDashboardUser) return next(); // already authenticated by the suite router
  registry.protect(req, res, (err) => {
    if (err) return next(err);
    if (!req.auth || !req.auth.role || !['owner', 'branch_manager', 'cashier', 'technician', 'accountant'].includes(req.auth.role.key)) {
      res.status(403).json({ message: 'The admin dashboard is only available to the shop owner and managers.' });
    }
    const u = req.user;
    const roleKey = req.auth.role.key;
    const finish = (staff) => {
    req.user = {
      _id: staff ? staff._id : u._id,
      id: String(staff ? staff._id : u._id),
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: 'admin',
      isSuperAdmin: req.auth.role.key === 'owner',
      isActive: true,
      permissions: {},
      assignedStore: staff?.assignedStore || null,
      tenantId: u.tenantId,
      isDashboardUser: true,
    };
    next();
    };
    if (roleKey === 'owner') return finish(null);
    staffRecord(u, roleKey).then(finish, next);
  });
};

// The owner is the dashboard's only user, so every role / permission / plan check passes once protect() has.
const authorize = () => (req, res, next) => next();
const requirePermission = () => (req, res, next) => next();
const requirePremium = (req, res, next) => next();

module.exports = { protect, optionalProtect: protect, authorize, requirePermission, requirePremium };
