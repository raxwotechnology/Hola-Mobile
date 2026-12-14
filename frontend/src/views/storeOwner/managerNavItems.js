import {
  LayoutDashboard, Package, ShoppingBag, Users, UsersRound, Clock,
  Calendar, Target, BarChart3, RotateCcw, Barcode,
  Wallet, Monitor, Globe, TrendingUp, Wrench, ShieldCheck, Smartphone,
  Building2, Receipt, DollarSign, PieChart, Coins, SmartphoneCharging, ShieldAlert, Timer, CreditCard
} from 'lucide-react';

const managerNavGroups = [
  {
    label: 'Dashboard',
    items: [
      { path: '/manager', label: 'Overview', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Employee Management',
    items: [
      { path: '/manager/employees',  label: 'Employees',  icon: UsersRound },
      { path: '/manager/attendance', label: 'Attendance', icon: Clock },
      { path: '/manager/leaves',     label: 'Leaves',     icon: Calendar },
      { path: '/manager/targets',    label: 'Targets',    icon: Target },
      { path: '/manager/performance',label: 'Performance',icon: BarChart3 },
    ],
  },
  {
    label: 'Store Operations',
    items: [
      { path: '/manager/products', label: 'Products',  icon: Package },
      { path: '/manager/orders',   label: 'Orders',    icon: ShoppingBag },
      { path: '/admin/imei-stock', label: 'IMEI Stock', icon: Smartphone },
      { path: '/manager/warranty', label: 'IMEI Warranty', icon: ShieldCheck },
      { path: '/manager/returns',  label: 'Returns',   icon: RotateCcw },
      { path: '/manager/repairs',  label: 'Device Repairs', icon: Wrench },
      { path: '/admin/hp',         label: 'Hire Purchase & Credit', icon: Wallet },
    ],
  },
  {
    label: 'Financial Management',
    items: [
      { path: '/admin/accounts',       label: 'Manage Accounts',    icon: Building2 },
      { path: '/admin/cheques',        label: 'Cheque Management',  icon: Receipt },
      { path: '/admin/expenses',       label: 'Expenses & Income',  icon: DollarSign },
      { path: '/admin/financials',     label: 'Financials & P&L',   icon: TrendingUp },
      { path: '/admin/profit-reports', label: 'Profit Reports',     icon: PieChart },
      { path: '/admin/reloads',        label: 'Reload & Card Stock',icon: SmartphoneCharging },
      { path: '/admin/cash-accountability', label: 'Cashier Cash Accountability', icon: ShieldAlert },
    ],
  },
  {
    label: 'Payroll & Compensation',
    items: [
      { path: '/admin/payroll',  label: 'Payroll',       icon: Coins },
      { path: '/admin/overtime', label: 'Overtime Pay',  icon: Clock },
      { path: '/admin/late-deductions', label: 'Late Deductions', icon: ShieldAlert },
    ],
  },
  {
    label: 'Trade-In & Pre-Owned',
    items: [
      { path: '/admin/trade-in',   label: 'Phone Trade-In', icon: Smartphone },
    ],
  },
  {
    label: 'Suppliers & Payments',
    items: [
      { path: '/manager/supplier-payments', label: 'Supplier Payments', icon: Wallet },
    ],
  },
  {
    label: 'Tools',
    items: [
      { path: '/pos',              label: 'POS Terminal',      icon: Monitor },
      { path: '/barcode-generator',label: 'Barcode Generator', icon: Barcode },
    ],
  },
  {
    label: 'Work & Attendance', // every role has its own attendance, leave, overtime and payslips
    items: [
      { path: '/employee/attendance', label: 'Attendance', icon: Clock },
      { path: '/employee/leaves', label: 'Leave Requests', icon: Calendar },
      { path: '/employee/overtime', label: 'Overtime', icon: Timer },
    ],
  },
  {
    label: 'Payroll',
    items: [
      { path: '/employee/salary', label: 'Salary & EPF/ETF', icon: CreditCard },
    ],
  },
  {
    label: 'Customer View',
    items: [
      { path: '/?site=1', label: 'Customer View', icon: Globe },
    ],
  },
];

import useAuthStore from '../../store/authStore';

// Menu path -> the permission key (see KEY_PERMISSION in authStore) that unlocks it; unlisted paths are always shown.
const PATH_KEY = {
  '/manager/employees': 'employees', '/manager/attendance': 'attendance', '/manager/leaves': 'leaves', '/manager/targets': 'targets',
  '/manager/performance': 'performance', '/manager/products': 'inventory', '/manager/orders': 'orders', '/admin/imei-stock': 'inventory',
  '/manager/warranty': 'warranty', '/manager/returns': 'returns', '/manager/repairs': 'repairs', '/admin/hp': 'hp',
  '/admin/accounts': 'accounts', '/admin/cheques': 'cheques', '/admin/expenses': 'expenses', '/admin/financials': 'financials',
  '/admin/profit-reports': 'profitReports', '/admin/reloads': 'reloads', '/admin/cash-accountability': 'cashAccountability',
  '/admin/payroll': 'payroll', '/admin/overtime': 'overtime', '/admin/late-deductions': 'lateDeductions', '/admin/trade-in': 'tradeIn',
  '/manager/supplier-payments': 'supplierPayments', '/pos': 'pos', '/barcode-generator': 'barcodes',
};

// The accountant's menu is just the money side of the shop.
const ACCOUNTANT_GROUPS = ['Financial Management', 'Payroll & Compensation', 'Suppliers & Payments', 'Work & Attendance', 'Payroll', 'Customer View'];

// Only what the manager's role grid grants (the server enforces the same grid).
const getFilteredManagerNavGroups = (user) => {
  const currentUser = user || (typeof window !== 'undefined' ? useAuthStore.getState().user : null);
  if (!currentUser) return managerNavGroups;
  if (currentUser.role === 'admin' || currentUser.isSuperAdmin) return managerNavGroups;

  var p = currentUser.permissions || {};
  const groups = currentUser.roleKey === 'accountant' ? managerNavGroups.filter((g) => ACCOUNTANT_GROUPS.includes(g.label)) : managerNavGroups;
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !PATH_KEY[i.path] || p[PATH_KEY[i.path]] === true) }))
    .filter((g) => g.items.length > 0);
};

const managerNavItems = managerNavGroups.flatMap(g => g.items);

export { managerNavGroups, getFilteredManagerNavGroups };
export default managerNavItems;
