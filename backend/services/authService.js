const DASHBOARD_BY_ROLE = {
  admin: '/admin',
  manager: '/manager',
  cashier: '/employee',
  stockEmployee: '/employee',
  deliveryGuy: '/delivery',
};

const dashboardFor = (role) => DASHBOARD_BY_ROLE[role] || '/';

// Single shape for "who is logged in", shared by login and /me.
const toSessionUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isSuperAdmin: user.isSuperAdmin || user.role === 'admin',
  permissions: user.permissions || {},
  phone: user.phone,
  assignedStore: user.assignedStore?._id || user.assignedStore,
  assignedStoreName: user.assignedStore?.name || '',
  employeeInfo: user.employeeInfo,
  redirectTo: dashboardFor(user.role),
});

module.exports = { dashboardFor, toSessionUser };
