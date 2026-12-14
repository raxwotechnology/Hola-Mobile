import { MODULES, ACTIONS, SPECIALS } from '../../core/permissions.js';

// Letters: v=view c=create e=edit d=delete a=approve ed=edit_draft pa=post_approve r=reverse ex=export vc=view_cost vp=view_private_hr ep=edit_private_hr as=assign cf=configure
const LETTER = {
  v: 'view',
  c: 'create',
  e: 'edit',
  ed: 'edit_draft',
  d: 'delete',
  a: 'approve',
  pa: 'post_approve',
  r: 'reverse',
  ex: 'export',
  vc: 'view_cost',
  vp: 'view_private_hr',
  ep: 'edit_private_hr',
  as: 'assign',
  cf: 'configure',
};

const build = (key, name, grants, specials, discountLimitPercent, tradeInLimitCents = 0) => ({
  key,
  name,
  isSystem: true,
  discountLimitPercent,
  tradeInLimitCents,
  grid: Object.fromEntries(
    MODULES.map((m) => [
      m,
      Object.fromEntries(
        ACTIONS.map((a) => [
          a,
          Boolean(
            (grants[m] && (typeof grants[m] == 'object' ? grants[m][a] : [...grants[m]].some((l) => LETTER[l] === a))) ||
            // Implicit grant fallbacks
            (a === 'edit_draft' && grants[m] && (typeof grants[m] === 'string' && grants[m].includes('e'))) ||
            (a == 'post_approve' && grants[m] && (typeof grants[m] === 'string' && grants[m].includes('a')))
          ),
        ])
      ),
    ])
  ),
  special: Object.fromEntries(SPECIALS.map((s) => [s, specials.includes(s)])),
});

const FULL = 'vceda';

export const DEFAULT_ROLES = [
  build('owner', 'Owner', Object.fromEntries(MODULES.map((m) => [m, FULL])), SPECIALS, 100),
  build(
    'branch_manager',
    'Branch Manager',
    {
      dashboard: 'v', pos: FULL, returns: 'vcea', inventory: FULL, purchases: 'vce', repairs: FULL,
      customers: 'vce', cash_drawer: FULL, staff: 'v', branches: 'v', reports: 'v', settings: 've',
    },
    ['view_cost_margin', 'approve_discount', 'void_invoice', 'approve_return', 'adjust_stock', 'export_reports'],
    20,
    5_000_000 // Rs 50,000
  ),
  build(
    'cashier',
    'Cashier',
    { dashboard: 'v', pos: 'vc', returns: 'vc', inventory: 'v', repairs: 'vc', customers: 'vce', cash_drawer: 'vc' },
    [],
    5
  ),
  build('technician', 'Technician', { dashboard: 'v', inventory: 'v', repairs: 've' }, [], 0),
  build(
    'accountant',
    'Accountant',
    {
      dashboard: 'v', pos: 'v', returns: 'v', inventory: 'v', purchases: 'vce', repairs: 'v', customers: 'v',
      finance: FULL, cash_drawer: FULL, payroll: FULL, reports: 'v',
    },
    ['view_cost_margin', 'export_reports'],
    0
  ),
];

// R05: Delivery and Stock / Warehouse role profiles with scoped workspaces
export const EXTENDED_ROLES = [
  build(
    'stock_warehouse',
    'Stock / Warehouse',
    { dashboard: 'v', inventory: FULL, purchases: 'v', pos: 'v' },
    ['adjust_stock'],
    0
  ),
  build(
    'delivery',
    'Delivery',
    { dashboard: 'v', pos: 'v' },
    [],
    0
  ),
];

export const ALL_SYSTEM_ROLES = [...DEFAULT_ROLES, ...EXTENDED_ROLES];
