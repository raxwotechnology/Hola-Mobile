import { create } from 'zustand';
import { can } from '../lib/permissions';
import { clearSession, getAuthProfile, hasSession, logoutUser } from '../lib/api';

// Maps a Cellivo session user to the shape the admin dashboard expects.
// The owner gets the whole admin dashboard, managers the same dashboard limited to what their role grid allows;
// every other role is sent back to the main app.
// Admin menu key -> the role-grid permission that unlocks it (one-to-one, so a role only sees what it was given).
const KEY_PERMISSION = {
  pos: 'pos.view', orders: 'pos.view', warranty: 'pos.view', reloads: 'pos.view', tradeIn: 'pos.view',
  vouchers: 'pos.edit', promotions: 'pos.edit', returns: 'returns.view', repairs: 'repairs.view',
  inventory: 'inventory.view', products: 'inventory.edit', categories: 'inventory.edit', phones: 'inventory.edit', barcodes: 'inventory.edit',
  stores: 'branches.view', suppliers: 'purchases.view', supplierPayments: 'purchases.view',
  employees: 'staff.view', attendance: 'staff.view', leaves: 'staff.view', letters: 'staff.view', targets: 'staff.view',
  payroll: 'payroll.view', salaryAdvances: 'payroll.view', overtime: 'payroll.view',
  accounts: 'finance.view', cheques: 'finance.view', hp: 'finance.view', expenses: 'finance.view', financials: 'finance.view', profitReports: 'finance.view',
  cashAccountability: 'cash_drawer.view', salesTracking: 'reports.view', reports: 'reports.view', predictions: 'reports.view',
  lateDeductions: 'payroll.view', performance: 'staff.view', aiAnalyzer: 'reports.view', customerHistory: 'customers.view',
};
const managerPermissions = (u) => Object.fromEntries(Object.entries(KEY_PERMISSION).map(([k, perm]) => [k, can(u, perm)]));

const toDashboardUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  shopName: u.shopName,
  tenant: u.tenant,
  roleName: u.role?.name,
  roleKey: u.role?.key,
  role: u.role.key === 'owner' ? 'admin' : ['branch_manager', 'technician', 'accountant'].includes(u.role?.key) ? 'manager' : 'cashier',
  isSuperAdmin: u.role?.key === 'owner',
  permissions: u.role?.key === 'owner' ? {} : managerPermissions(u),
});

const anonymous = { user: null, isAuthenticated: false, isHydrated: true };
let pending = null; // ProtectedRoute and ClientProviders both call initAuth: share one request

const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  isHydrated: false,

  initAuth: () => {
    if (!hasSession()) {
      set(anonymous);
      return Promise.resolve();
    }
    pending ??= getAuthProfile()
      .then(({ data }) => set({ user: toDashboardUser(data), isAuthenticated: true, isHydrated: true }))
      .catch(() => {
        clearSession();
        set(anonymous);
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  },

  login: (userData) => set({ user: userData, isAuthenticated: true, isHydrated: true }),
  setUser: (userData) => set({ user: userData }),

  logout: async () => {
    try {
      await logoutUser();
    } catch {
      // Local logout still completes if the API is unavailable.
    }
    clearSession();
    set(anonymous);
  },
}));

export default useAuthStore;