// Mirrors the backend role grid (backend/src/core/permissions.js). The server still checks every request;
// this only decides what the screens show. `user` is the /auth/me payload.
export const can = (user, key) => {
  if (!user) return false;
  if (user.role.key === 'owner') return true;
  const [mod, action] = key.split('.');
  return user.permissions?.grid?.[mod]?.[action] === true;
};

// Which permission each dashboard menu item needs.
export const MENU_PERMISSION = {
  Dashboard: 'dashboard.view',
  'New Sale': 'pos.create',
  Sales: 'pos.view',
  Inventory: 'inventory.view',
  Purchases: 'purchases.view',
  Repairs: 'repairs.view',
  Customers: 'customers.view',
  Finance: 'finance.view',
  Staff: 'staff.view',
  Branches: 'branches.view',
  Reports: 'reports.view',
  Settings: 'settings.view',
};

// Where each role lands after login (the owner's admin dashboard, the manager-style dashboard, the cashier's employee portal).
export const HOME_BY_ROLE = {
  owner: '/admin', branch_manager: '/manager', technician: '/manager', accountant: '/admin/financials', cashier: '/employee',
};
