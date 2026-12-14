import { getContext } from './tenantContext.js';
import { forbidden, unauthorized } from './errors.js';

/**
 * Standardized resource names across all Cellivo modules.
 * Use these constants in requireCan() and can() checks.
 */
export const RESOURCES = {
  USERS: 'users',
  ROLES: 'roles',
  STAFF: 'staff',
  PRIVATE_HR: 'private_hr',
  ATTENDANCE: 'attendance',
  POLICIES: 'attendance_policies',
  LEAVES: 'leaves',
  OVERTIME: 'overtime',
  PAYROLL: 'payroll',
  ADVANCES: 'advances',
  COMMISSIONS: 'commissions',
  TARGETS: 'targets',
  TEMPLATES: 'templates',
  OVERVIEW: 'overview',
  PURCHASES: 'purchases',
  INVENTORY: 'inventory',
  POS: 'pos',
  BRANCHES: 'branches',
  CUSTOMERS: 'customers',
  FINANCE: 'finance',
  REPAIRS: 'repairs',
  SETTINGS: 'settings',
  REPORTS: 'reports',
  DASHBOARD: 'dashboard',
};

export const MODULES = [
  'dashboard', 'pos', 'returns', 'inventory', 'purchases', 'repairs', 'customers',
  'finance', 'cash_drawer', 'staff', 'payroll', 'branches', 'reports', 'settings',
];

export const ACTIONS = [
  'view',
  'create',
  'edit',
  'edit_draft',
  'delete',
  'approve',
  'post_approve',
  'reverse',
  'export',
  'view_cost',
  'view_private_hr',
  'edit_private_hr',
  'assign',
  'configure',
];

export const SPECIALS = [
  'view_cost_margin',
  'override_price',
  'approve_discount',
  'void_invoice',
  'approve_return',
  'adjust_stock',
  'view_all_branches',
  'export_reports',
];

/**
 * Shared permission verification engine for all developers (Nipun, Gayan, Mohomad, Avishka).
 *
 * @param {Object} userOrAuth - User document or auth context (req.auth / req.user)
 * @param {string} action - One of ACTIONS (e.g. 'view', 'create', 'post_approve', 'view_cost', etc.)
 * @param {string|null} branchId - Target branch ID for the operation, or null if org-wide
 * @param {Object|string|null} object - Target resource string or entity object
 * @returns {boolean} Whether the action is permitted
 */
export function can(userOrAuth, action, branchId = null, object = null) {
  if (!userOrAuth) return false;

  const role = userOrAuth.role;
  const roleKey = role?.key;

  // 1. Customer scope: own data only
  if (roleKey === 'customer') {
    if (!object || typeof object === 'string') return false;
    const uid = String(userOrAuth.userId || userOrAuth._id || '');
    const objOwner = String(object.customerId || object.userId || object._id || '');
    return uid !== '' && uid === objOwner;
  }

  // 2. Owner scope: organization-wide access
  if (roleKey === 'owner') {
    return true;
  }

  // 3. Branch scope check: user must belong to target branch or have view_all_branches
  const targetBranch = branchId || (object && typeof object === 'object' ? object.branchId : null);
  if (targetBranch) {
    const userBranches = (userOrAuth.branchIds || []).map((b) => String(b._id || b));
    const hasBranch = userBranches.includes(String(targetBranch));
    const canSeeAll = role?.special?.view_all_branches === true;
    if (!hasBranch && !canSeeAll) {
      return false;
    }
  }

  // 4. Role Scope Boundaries
  // Cashier: own counter, no salary or bank data (view_private_hr / edit_private_hr denied),
  // no system permission admin or role configuration
  if (roleKey === 'cashier') {
    if (action === 'view_private_hr' || action === 'edit_private_hr') return false;
    if (action === 'configure' || action === 'assign') return false;
  }

  // Stock / Warehouse: assigned branch stock only, no private HR, no permission admin
  if (roleKey === 'stock_warehouse') {
    if (action === 'view_private_hr' || action === 'edit_private_hr') return false;
    if (action === 'configure' || action === 'assign') return false;
    if (action === 'post_approve' && object?.isFinancial) return false;
  }

  // Delivery: assigned jobs only, no private HR, no cost view, no permission admin
  if (roleKey === 'delivery') {
    if (action === 'view_private_hr' || action === 'edit_private_hr' || action === 'view_cost') return false;
    if (action === 'configure' || action === 'assign') return false;
  }

  // Accountant: ledgers and reports, but not permission admin
  if (roleKey === 'accountant') {
    if (action === 'configure' && (object === 'roles' || object === 'permissions' || object === 'users')) {
      return false;
    }
  }

  // Technician: assigned repairs and parts, no HR or finance admin
  if (roleKey === 'technician') {
    if (action === 'view_private_hr' || action === 'edit_private_hr') return false;
    if (action === 'configure' || action === 'assign') return false;
  }

  // Extract resource key from object string or object.resource property
  const resourceKey = typeof object === 'string' ? object : object?.resource;

  // 5. User module grant overrides take precedence over role defaults
  const userGrants = userOrAuth.grants || userOrAuth.overrides;
  if (userGrants && resourceKey && userGrants[resourceKey]?.[action] !== undefined) {
    return Boolean(userGrants[resourceKey][action]);
  }

  // 6. Role Grid evaluation
  if (resourceKey && role?.grid?.[resourceKey]) {
    const gridRes = role.grid[resourceKey];
    if (gridRes[action] != undefined) {
      return Boolean(gridRes[action]);
    }
    // Fallback aliases for granular actions
    if (action === 'edit_draft' && gridRes.edit !== undefined) return Boolean(gridRes.edit);
    if (action === 'post_approve' && gridRes.approve !== undefined) return Boolean(gridRes.approve);
    if (action === 'reverse' && (gridRes.delete !== undefined || gridRes.approve !== undefined)) {
      return Boolean(gridRes.delete || gridRes.approve);
    }
  }

  // 7. Special grants mapping
  if (action == 'view_cost') {
    return role?.special?.view_cost_margin === true;
  }
  if (action === 'export') {
    return role?.special?.export_reports === true || (resourceKey ? role?.grid?.[resourceKey]?.view === true : false);
  }

  // Fallback: check if resource grid has the action
  if (resourceKey && role?.grid?.[resourceKey]?.[action]) {
    return true;
  }

  return false;
}

/** Legacy support: Does this role allow "module.action"? Owner always passes. */
export function hasPermission(role, key) {
  if (!role) return false;
  if (role.key === 'owner') return true;
  const [mod, action] = key.split('.');
  return role.grid?.[mod]?.[action] === true;
}

export const hasSpecial = (role, name) => !!role && (role.key === 'owner' || role.special?.[name] === true);

const roleOf = () => getContext()?.role;

/**
 * Modern route guard: requireCan('create', RESOURCES.PURCHASES, (req) => req.body.branchId)
 * Returns a standardized 403 Forbidden envelope on denial:
 * { success: false, message: 'You do not have permission to perform this action', code: 'FORBIDDEN' }
 */
export const requireCan = (action, resourceOrGetResource, getBranchIdFn = null, getObjectFn = null) => {
  return (req, res, next) => {
    const user = req.auth;
    if (!user) return next(unauthorized('Not authorized'));

    var resource = typeof resourceOrGetResource === 'function' ? resourceOrGetResource(req) : resourceOrGetResource;

    let branchId = null;
    if (getBranchIdFn) {
      branchId = getBranchIdFn(req);
    } else {
      branchId = req.headers['x-branch-id'] || req.body?.branchId || req.query?.branchId || (user.branchIds.length === 1 ? user.branchIds[0] : null);
    }

    let obj = resource;
    if (getObjectFn) {
      obj = getObjectFn(req);
    }

    const allowed = can(user, action, branchId, obj);
    if (!allowed) {
      return next(forbidden('You do not have permission to perform this action in this branch', 'FORBIDDEN'));
    }
    next();
  };
};

/** Route guard: requirePermission('pos.create'). Checked on the server, per request. */
export const requirePermission = (key) => {
  const [mod, action] = key.split('.');
  if (!MODULES.includes(mod) || !ACTIONS.includes(action)) throw new Error(`Unknown permission "${key}"`);
  return (req, res, next) => (hasPermission(roleOf(), key) ? next() : next(forbidden()));
};

/** Route guard for special permissions: requireSpecial('view_cost_margin'). */
export const requireSpecial = (name) => {
  if (!SPECIALS.includes(name)) throw new Error(`Unknown special permission "${name}"`);
  return (req, res, next) => (hasSpecial(roleOf(), name) ? next() : next(forbidden()));
};

/** Owner-only routes (roles, sessions of the whole tenant, audit log). */
export const requireOwner = (req, res, next) => (roleOf()?.key === 'owner' ? next() : next(forbidden('Owner access required')));
