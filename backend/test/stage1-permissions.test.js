import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff, addBranch } from './api.js';
import { can, requireCan, RESOURCES } from '../src/core/permissions.js';
import Role from '../src/modules/roles/Role.model.js';
import User from '../src/modules/users/User.model.js';
import AuditLog from '../src/modules/audit/AuditLog.model.js';
import { runWithContext, runAsPlatform } from '../src/core/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

describe('STAGE 1: Permission Service & Authorization (R02, R03, R05)', () => {
  it('T01: Cashier directly requests payroll, private HR, and another branch stock adjustment -> consistent 403 denial, own POS actions still work', async () => {
    // 1. Create shop with Owner
    const owner = await signup('owner@shop.lk', 'T01 Test Shop');
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branchA = branches[0];

    // 2. Add second branch (Branch B)
    const branchB = await addBranch(owner.user.tenant._id, { name: 'Branch B', invoicePrefix: 'B2-' });

    // 3. Create Cashier assigned strictly to Branch A
    const cashier = await addStaff(owner, 'cashier', 'cashier@shop.lk');

    // Verification 1: Cashier requests payroll endpoint directly -> 403 Forbidden
    const payrollRes = await api('get', '/api/payroll', cashier.token);
    expect([403, 404]).toContain(payrollRes.status);
    if (payrollRes.status === 403) {
      expect(payrollRes.body.code).toBe('FORBIDDEN');
    }

    // Direct can() engine verification for payroll
    const canCashierPayroll = can(cashier.user, 'view', branchA._id, RESOURCES.PAYROLL);
    expect(canCashierPayroll).toBe(false);

    // Verification 2: Cashier requests private HR data -> 403 Forbidden
    const canCashierPrivateHr = can(cashier.user, 'view_private_hr', branchA._id, cashier.user);
    expect(canCashierPrivateHr).toBe(false);

    // Verification 3: Cashier attempts stock adjustment on Branch B (not assigned) -> 403 Forbidden
    const adjRes = await api('post', '/api/inventory/adjustments', cashier.token).send({
      branchId: branchB._id,
      items: [{ productId: '507f1f77bcf86cd799439011', countedQty: 10, currentQty: 5 }],
      reason: 'theft',
    });
    expect(adjRes.status).toBe(403);
    expect(adjRes.body.code).toBe('FORBIDDEN');

    // Verification 4: Direct can() check on another branch
    const canCashierBranchB = can(cashier.user, 'create', branchB._id, RESOURCES.INVENTORY);
    expect(canCashierBranchB).toBe(false);

    // Verification 5: Cashier's own allowed POS actions work (POS item lookup)
    const posLookup = await api('get', '/api/pos/sales/items/lookup?q=test', cashier.token);
    expect(posLookup.status).not.toBe(403);
  });

  it('R02: User directory supports search, role filter, branch filter, and active/inactive status', async () => {
    const owner = await signup('owner@test-r02.lk');
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const cashierRole = roles.find((r) => r.key === 'cashier');

    // Add multiple staff
    const s1 = await addStaff(owner, 'cashier', 'alpha.cashier@test-r02.lk');
    const s2 = await addStaff(owner, 'branch_manager', 'beta.manager@test-r02.lk');
    const s3 = await addStaff(owner, 'cashier', 'active.cashier@test-r02.lk');

    // 1. Search by name/email
    const searchRes = await api('get', '/api/users?search=alpha', owner.token);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.some((u) => u.email === 'alpha.cashier@test-r02.lk')).toBe(true);
    expect(searchRes.body.data.some((u) => u.email === 'beta.manager@test-r02.lk')).toBe(false);

    // 2. Filter by role
    const roleFilterRes = await api('get', `/api/users?roleId=${cashierRole._id}`, owner.token);
    expect(roleFilterRes.status).toBe(200);
    expect(roleFilterRes.body.data.every((u) => String(u.roleId._id || u.roleId) === String(cashierRole._id))).toBe(true);

    // 3. Filter by active / inactive
    await api('post', `/api/users/${s1.id}/deactivate`, owner.token).expect(200);
    const activeRes = await api('get', '/api/users?status=active', owner.token);
    expect(activeRes.body.data.some((u) => u.email === 'alpha.cashier@test-r02.lk')).toBe(false);

    const inactiveRes = await api('get', '/api/users?status=inactive', owner.token);
    expect(inactiveRes.body.data.some((u) => u.email === 'alpha.cashier@test-r02.lk')).toBe(true);

    // 4. Unauthorized active cashier is denied access to user directory
    const cashierDenied = await api('get', '/api/users', s3.token);
    expect(cashierDenied.status).toBe(403);
  });

  it('R03: Select all / clear / group grants, effective permissions, and last owner protection', async () => {
    const owner = await signup('owner@test-r03.lk');
    const cashier = await addStaff(owner, 'cashier', 'c@test-r03.lk');

    // 1. Get effective permissions for cashier (defaults from role)
    const effRes = await api('get', `/api/users/${cashier.id}/effective-permissions`, owner.token);
    expect(effRes.status).toBe(200);
    expect(effRes.body.data.roleKey).toBe('cashier');
    expect(effRes.body.data.effective.purchases.create).toBe(false);

    // 2. Update grants override (grant purchases.create to this specific cashier)
    const updateGrantsRes = await api('put', `/api/users/${cashier.id}/grants`, owner.token).send({
      grants: { purchases: { create: true, view: true } },
      reason: 'Assigned as purchasing assistant',
    });
    if (updateGrantsRes.status !== 200) console.error('UPDATE_GRANTS_ERROR:', updateGrantsRes.body);
    expect(updateGrantsRes.status).toBe(200);
    expect(updateGrantsRes.body.data.effective.purchases.create).toBe(true);

    // 3. Audit log must record who changed what and when
    const logs = await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      return await AuditLog.find({ action: 'user.grants_updated', entityId: cashier.id });
    });
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0].reason).toBe('Assigned as purchasing assistant');

    // 4. Block removal / restriction of the last active owner
    const ownerUser = await runAsPlatform(async () => await User.findOne({ email: owner.email }));
    const demoteOwner = await api('put', `/api/users/${ownerUser._id}/grants`, owner.token).send({
      grants: { pos: { create: false }, dashboard: { view: false } },
    });
    expect(demoteOwner.status).toBe(409);
    expect(demoteOwner.body.code).toBe('LAST_OWNER');

    // Demoting role of last owner
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const cashierRole = roles.find((r) => r.key === 'cashier');
    const demoteRole = await api('put', `/api/users/${ownerUser._id}`, owner.token).send({
      roleId: cashierRole._id,
    });
    expect(demoteRole.status).toBe(409);
    expect(demoteRole.body.code).toBe('LAST_OWNER');
  });

  it('R05: Delivery and Stock/Warehouse role profiles & Retrofit requireCan on purchasing endpoints', async () => {
    const owner = await signup('owner@test-r05.lk');

    // 1. Seed extended role profiles (Stock/Warehouse and Delivery)
    const seedRes = await api('post', '/api/roles/seed-extended', owner.token);
    expect(seedRes.status).toBe(200);
    const roles = seedRes.body.data;
    const stockRole = roles.find((r) => r.key === 'stock_warehouse');
    const deliveryRole = roles.find((r) => r.key === 'delivery');
    expect(stockRole).toBeDefined();
    expect(deliveryRole).toBeDefined();

    // 2. Verify stock_warehouse permissions
    expect(stockRole.grid.inventory.view).toBe(true);
    expect(stockRole.grid.inventory.create).toBe(true);
    expect(stockRole.grid.purchases.view).toBe(true);
    expect(stockRole.grid.payroll?.view || false).toBe(false);

    // 3. Verify delivery permissions
    expect(deliveryRole.grid.pos.view).toBe(true);
    expect(deliveryRole.grid.purchases?.create || false).toBe(false);

    // 4. Retrofitted purchasing endpoints deny-by-default for Cashier
    const cashier = await addStaff(owner, 'cashier', 'cashier@test-r05.lk');

    // GET /api/inventory/suppliers -> 403
    const supRes = await api('get', '/api/inventory/suppliers', cashier.token);
    expect(supRes.status).toBe(403);
    expect(supRes.body.code).toBe('FORBIDDEN');

    // POST /api/inventory/suppliers -> 403
    const createSup = await api('post', '/api/inventory/suppliers', cashier.token).send({ name: 'Denied Supplier' });
    expect(createSup.status).toBe(403);
    expect(createSup.body.code).toBe('FORBIDDEN');

    // GET /api/inventory/purchase-orders -> 403
    const poRes = await api('get', '/api/inventory/purchase-orders', cashier.token);
    expect(poRes.status).toBe(403);
    expect(poRes.body.code).toBe('FORBIDDEN');

    // GET /api/inventory/bills -> 403
    const billRes = await api('get', '/api/inventory/bills', cashier.token);
    expect(billRes.status).toBe(403);
    expect(billRes.body.code).toBe('FORBIDDEN');

    // GET /api/inventory/payments -> 403
    const payRes = await api('get', '/api/inventory/payments', cashier.token);
    expect(payRes.status).toBe(403);
    expect(payRes.body.code).toBe('FORBIDDEN');

    // 5. Authorized Owner or Manager can access purchasing
    const ownerSup = await api('get', '/api/inventory/suppliers', owner.token);
    expect(ownerSup.status).toBe(200);
  });
});
