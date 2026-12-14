import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff, addBranch } from './api.js';
import StaffProfile from '../src/modules/staff/StaffProfile.model.js';
import StaffPrivateHr from '../src/modules/staff/StaffPrivateHr.model.js';
import SalaryHistory from '../src/modules/staff/SalaryHistory.model.js';
import BranchAssignment from '../src/modules/staff/BranchAssignment.model.js';
import StaffHistory from '../src/modules/staff/StaffHistory.model.js';
import AuditLog from '../src/modules/audit/AuditLog.model.js';
import User from '../src/modules/users/User.model.js';
import Invoice from '../src/modules/pos/models/Invoice.model.js';
import { runWithContext } from '../src/core/tenantContext.js';
import { decrypt } from '../src/core/crypto.js';
import { hashPassword } from '../src/core/password.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

describe('STAGE 2: Staff & HR Records (R04, R06, R07, R08, R09)', () => {
  it('HR-01: Create staff, assign branch/salary -> identity appears in selectors; customer signup cannot create staff', async () => {
    // 1. Owner sets up shop
    const owner = await signup('owner@hr01.lk', 'HR01 Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branchA = branches[0];
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const technicianRole = roles.find((r) => r.key === 'technician');

    // 2. Create staff member via /api/staff
    const createStaffRes = await api('post', '/api/staff', owner.token).send({
      name: 'Sunil Perera',
      email: 'sunil@hr01.lk',
      phone: '+94771234567',
      roleId: technicianRole._id,
      branchId: branchA._id,
      nic: '198512345678',
      department: 'Repairs',
      designation: 'Senior Phone Technician',
      baseSalaryCents: 6500000, // 65,000 LKR in cents
      employmentStatus: 'confirmed',
      bankDetails: {
        bankName: 'Commercial Bank',
        branchName: 'Kollupitiya',
        accountHolderName: 'Sunil Perera',
        accountNumber: '800123456789',
        swiftCode: 'COMBKLKXXXX',
      },
      emergencyContacts: [{ name: 'Kamala Perera', relationship: 'Spouse', phone: '+94779876543' }],
    });

    expect(createStaffRes.status).toBe(201);
    expect(createStaffRes.body.success).toBe(true);
    const staff = createStaffRes.body.data;
    expect(staff.department).toBe('Repairs');
    expect(staff.baseSalaryCents).toBe(6500000);
    expect(staff.userId.name).toBe('Sunil Perera');

    // Verify staff appears in directory / selectors (attendance & payroll selectors query /api/staff)
    const listRes = await api('get', '/api/staff?department=Repairs', owner.token);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.length).toBe(1);
    expect(listRes.body.items[0].userId.email).toBe('sunil@hr01.lk');
    // NIC is masked in standard lists (R08)
    expect(listRes.body.items[0].nic).not.toBe('198512345678');
    expect(listRes.body.items[0].nic).toContain('*');

    // 3. Customer self-registration cannot create staff or inject roles
    const maliciousSignup = await api('post', '/api/auth/register').send({
      name: 'Hacker',
      shopName: 'Fake Shop',
      email: 'hacker@fake.lk',
      password: 'Password123!',
      phone: '+94770000000',
      roleId: technicianRole._id,
      isStaff: true,
      staffProfile: { department: 'Management' },
    });
    // Should be rejected with 400 Bad Request
    expect(maliciousSignup.status).toBe(400);
    expect(maliciousSignup.body.message).toMatch(/Public registration cannot specify roles or staff profiles/i);
  });

  it('HR-02: Deactivate staff who issued an invoice -> sign-in blocked immediately, invoice still shows original issuer', async () => {
    // 1. Owner sets up shop
    const owner = await signup('owner@hr02.lk', 'HR02 Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branchA = branches[0];
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const cashierRole = roles.find((r) => r.key === 'cashier');

    // 2. Create staff cashier
    const createStaffRes = await api('post', '/api/staff', owner.token).send({
      name: 'Kasun Dias',
      email: 'kasun@hr02.lk',
      phone: '+94775551122',
      roleId: cashierRole._id,
      branchId: branchA._id,
      nic: '199255500111',
      department: 'Sales',
      baseSalaryCents: 4500000,
    });
    expect(createStaffRes.status).toBe(201);
    const staffId = createStaffRes.body.data._id;
    const cashierUserId = createStaffRes.body.data.userId._id;

    // Set a known password for Kasun so he can log in
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const pwHash = await hashPassword('Password123!');
      await User.updateOne({ _id: cashierUserId }, { passwordHash: pwHash });
    });

    // Verify cashier can log in
    const loginRes = await api('post', '/api/auth/login').send({
      email: 'kasun@hr02.lk',
      password: 'Password123!', // same as owner signup
    });
    expect(loginRes.status).toBe(200);
    const cashierToken = loginRes.body.token;

    // 3. Create an invoice issued by Kasun
    let invoiceId;
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const inv = await Invoice.create({
        invoiceNumber: 'INV-2026-001',
        branchId: branchA._id,
        salespersonId: cashierUserId,
        subtotalCents: 150000,
        grandTotalCents: 150000,
        lines: [
          {
            name: 'Screen Protector',
            qty: 1,
            unitPriceCents: 150000,
            grossCents: 150000,
            netCents: 150000,
            lineTotalCents: 150000,
          },
        ],
        status: 'completed',
      });
      invoiceId = inv._id;
    });

    // 4. Soft deactivate Kasun via /api/staff/:id/deactivate
    const deactivateRes = await api('post', `/api/staff/${staffId}/deactivate`, owner.token).send({
      reason: 'Resigned on notice',
    });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.success).toBe(true);

    // 5. Verify sign-in is blocked immediately
    const loginAfterDeactivate = await api('post', '/api/auth/login').send({
      email: 'kasun@hr02.lk',
      password: 'Password123!',
    });
    expect([401, 403]).toContain(loginAfterDeactivate.status);

    // Existing active session token is also revoked
    const authedRequest = await api('get', '/api/auth/me', cashierToken);
    expect([401, 403]).toContain(authedRequest.status);

    // 6. Historic invoice STILL shows original issuer (salespersonId is preserved, never deleted or nullified)
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const inv = await Invoice.findById(invoiceId).populate('salespersonId', 'name email isActive');
      expect(inv).not.toBeNull();
      expect(inv.salespersonId).not.toBeNull();
      expect(String(inv.salespersonId._id)).toBe(String(cashierUserId));
      expect(inv.salespersonId.name).toBe('Kasun Dias');
      expect(inv.salespersonId.isActive).toBe(false); // soft deactivated
    });
  });

  it('R04: POS PIN with server pepper, lockout after 5 failures, and session user restriction', async () => {
    const owner = await signup('owner@r04.lk', 'R04 Shop');
    const cashier = await addStaff(owner, 'cashier', 'cashier@r04.lk');

    // 1. Set POS PIN for cashier (4-6 digits)
    const setPinRes = await api('post', `/api/staff/${cashier.user._id}/pos-pin`, owner.token).send({
      pin: '5678',
      confirmPin: '5678',
    });
    expect(setPinRes.status).toBe(200);
    expect(setPinRes.body.success).toBe(true);

    // 2. Reject non 4-6 digit PIN
    const invalidPinRes = await api('post', `/api/staff/${cashier.user._id}/pos-pin`, owner.token).send({
      pin: '12', // too short
    });
    expect(invalidPinRes.status).toBe(400);

    // 3. Restriction: User A cannot verify User B's POS PIN ("verify only for the session user")
    const foreignVerifyRes = await api('post', '/api/staff/verify-pos-pin', owner.token).send({
      userId: cashier.user._id, // owner trying to verify cashier's pin
      pin: '5678',
    });
    expect(foreignVerifyRes.status).toBe(403);
    expect(foreignVerifyRes.body.message).toMatch(/active session user/i);

    // 4. Rate-limiting: 5 wrong attempts lock the account for 15 minutes
    for (let i = 1; i <= 4; i++) {
      const wrongAttempt = await api('post', '/api/staff/verify-pos-pin', cashier.token).send({
        userId: cashier.user._id,
        pin: '9999',
      });
      expect(wrongAttempt.status).toBe(400);
      expect(wrongAttempt.body.message).toContain('attempts remaining');
    }

    // 5th failed attempt -> 429 POS_PIN_LOCKED
    const fifthAttempt = await api('post', '/api/staff/verify-pos-pin', cashier.token).send({
      userId: cashier.user._id,
      pin: '9999',
    });
    expect(fifthAttempt.status).toBe(429);
    expect(fifthAttempt.body.code).toBe('POS_PIN_LOCKED');

    // Subsequent attempt during lock (even with correct PIN) -> 429 POS_PIN_LOCKED
    const attemptDuringLock = await api('post', '/api/staff/verify-pos-pin', cashier.token).send({
      userId: cashier.user._id,
      pin: '5678', // correct PIN, but account is locked
    });
    expect(attemptDuringLock.status).toBe(429);

    // Reset lock manually for verification of success
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      await User.updateOne({ _id: cashier.user._id }, { posPinLockedUntil: null, posPinFailedAttempts: 0 });
    });

    // Successful quick POS PIN verification
    const validVerify = await api('post', '/api/staff/verify-pos-pin', cashier.token).send({
      userId: cashier.user._id,
      pin: '5678',
    });
    expect(validVerify.status).toBe(200);
    expect(validVerify.body.verified).toBe(true);
  });

  it('R08: Private HR data is AES-256-GCM encrypted at rest, masked by default, guarded by grants and audited', async () => {
    const owner = await signup('owner@r08.lk', 'R08 Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branchA = branches[0];
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const cashierRole = roles.find((r) => r.key === 'cashier');
    const cashier = await addStaff(owner, 'cashier', 'cashier@r08.lk');

    // 1. Create staff with sensitive private HR details
    const createRes = await api('post', '/api/staff', owner.token).send({
      name: 'Nimal Silva',
      email: 'nimal@r08.lk',
      phone: '+94773334444',
      roleId: cashierRole._id,
      branchId: branchA._id,
      nic: '198899900012',
      department: 'Sales',
      baseSalaryCents: 5000000,
      bankDetails: {
        bankName: 'Bank of Ceylon',
        accountNumber: '12345678901234',
        accountHolderName: 'Nimal Silva',
      },
    });
    expect(createRes.status).toBe(201);
    const staffId = createRes.body.data._id;

    // 2. Verify AES-256-GCM encryption at rest in MongoDB directly
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const privateHrDoc = await StaffPrivateHr.findOne({ staffId }).lean();
      expect(privateHrDoc).not.toBeNull();
      // Raw string in database must NOT be the plaintext NIC or account number
      expect(privateHrDoc.nicEncrypted).not.toBe('198899900012');
      expect(privateHrDoc.nicEncrypted).toContain(':'); // IV:AuthTag:Ciphertext
      expect(decrypt(privateHrDoc.nicEncrypted)).toBe('198899900012');

      expect(privateHrDoc.bankDetails.accountNumberEncrypted).not.toBe('12345678901234');
      expect(privateHrDoc.bankDetails.accountNumberEncrypted).toContain(':');
      expect(decrypt(privateHrDoc.bankDetails.accountNumberEncrypted)).toBe('12345678901234');
      expect(privateHrDoc.bankDetails.accountNumberMasked).toBe('**** **** 1234');
    });

    // 3. Cashier attempts to read private HR -> 403 Forbidden (no view_private_hr grant)
    const cashierPrivateHrRead = await api('get', `/api/staff/${staffId}/private-hr`, cashier.token);
    expect(cashierPrivateHrRead.status).toBe(403);
    expect(cashierPrivateHrRead.body.code).toBe('FORBIDDEN');

    // 4. Owner reads private HR (Owner holds view_private_hr)
    const ownerPrivateHrRead = await api('get', `/api/staff/${staffId}/private-hr`, owner.token);
    expect(ownerPrivateHrRead.status).toBe(200);
    expect(ownerPrivateHrRead.body.data.nic).toBe('198899900012');
    expect(ownerPrivateHrRead.body.data.bankDetails.accountNumber).toBe('12345678901234');

    // 5. Verify every private HR read is audited (R08 requirement)
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const auditEntry = await AuditLog.findOne({
        action: 'private_hr.read',
        entity: 'StaffPrivateHr',
      }).lean();
      expect(auditEntry).not.toBeNull();
      expect(String(auditEntry.userId)).toBe(String(owner.user._id));
    });
  });

  it('R09: Staff timeline logs salary revisions with effective dates, branch transfers, and role changes', async () => {
    const owner = await signup('owner@r09.lk', 'R09 Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branchA = branches[0];
    const branchB = await addBranch(owner.user.tenant._id, { name: 'Kandy Branch', invoicePrefix: 'KD-' });
    const roles = (await api('get', '/api/roles', owner.token)).body.data;
    const cashierRole = roles.find((r) => r.key === 'cashier');
    const managerRole = roles.find((r) => r.key === 'branch_manager');

    // 1. Create staff
    const createRes = await api('post', '/api/staff', owner.token).send({
      name: 'Anura Bandara',
      email: 'anura@r09.lk',
      phone: '+94774445566',
      roleId: cashierRole._id,
      branchId: branchA._id,
      nic: '199044400077',
      department: 'Sales',
      baseSalaryCents: 4000000,
    });
    const staffId = createRes.body.data._id;

    // 2. Perform Salary Revision
    const salaryUpdateRes = await api('put', `/api/staff/${staffId}`, owner.token).send({
      baseSalaryCents: 5500000, // increased to 55,000
      salaryReason: 'Annual performance promotion',
      effectiveSalaryDate: new Date('2026-11-01'),
    });
    expect(salaryUpdateRes.status).toBe(200);
    expect(salaryUpdateRes.body.data.baseSalaryCents).toBe(5500000);

    // 3. Perform Branch Transfer & Role Promotion
    const transferRes = await api('put', `/api/staff/${staffId}`, owner.token).send({
      branchId: branchB._id,
      branchReason: 'Transferred to manage Kandy branch',
      roleId: managerRole._id,
      roleReason: 'Promoted to Branch Manager',
      department: 'Management',
      designation: 'Branch Manager',
    });
    expect(transferRes.status).toBe(200);

    // 4. Verify Timeline / History endpoint
    const historyRes = await api('get', `/api/staff/${staffId}/history`, owner.token);
    expect(historyRes.status).toBe(200);
    const timeline = historyRes.body.data;
    const actions = timeline.map((t) => t.action);

    expect(actions).toContain('created');
    expect(actions).toContain('salary_updated');
    expect(actions).toContain('branch_reassigned');
    expect(actions).toContain('role_changed');

    // 5. Verify effective-dated SalaryHistory in DB
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const salaries = await SalaryHistory.find({ staffId }).sort({ effectiveFrom: 1 }).lean();
      expect(salaries.length).toBe(2);
      expect(salaries[0].baseSalaryCents).toBe(4000000);
      expect(salaries[0].effectiveTo).not.toBeNull(); // closed
      expect(salaries[1].baseSalaryCents).toBe(5500000);
      expect(salaries[1].effectiveTo).toBeNull(); // active
      expect(salaries[1].reason).toBe('Annual performance promotion');

      const assignments = await BranchAssignment.find({ staffId }).sort({ effectiveFrom: 1 }).lean();
      expect(assignments.length).toBe(2);
      expect(String(assignments[0].branchId)).toBe(String(branchA._id));
      expect(assignments[0].effectiveTo).not.toBeNull(); // closed
      expect(String(assignments[1].branchId)).toBe(String(branchB._id));
      expect(assignments[1].effectiveTo).toBeNull(); // active
    });
  });
});
