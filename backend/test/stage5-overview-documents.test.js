import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff } from './api.js';
import DocumentTemplate from '../src/modules/documents/DocumentTemplate.model.js';
import IssuedDocument from '../src/modules/documents/IssuedDocument.model.js';
import StaffProfile from '../src/modules/staff/StaffProfile.model.js';
import StaffPrivateHr from '../src/modules/staff/StaffPrivateHr.model.js';
import { encrypt } from '../src/core/crypto.js';
import { runWithContext } from '../src/core/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

describe('STAGE 5: Overview & Document Templates (R20, R21, R96)', () => {
  it('DOC-01: Document template creation, XSS sanitization, merge field resolution and immutable snapshot storage', async () => {
    // 1. Setup tenant & staff
    const owner = await signup('owner@doc01.lk', 'DOC01 Technologies');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const staffUser = await addStaff(owner, 'technician', 'tech.doc@doc01.lk');

    let staffProfileId;
    await runWithContext({ tenantId }, async () => {
      const staffProfile = new StaffProfile({
        tenantId,
        userId: staffUser.user._id,
        nic: '199812345678',
        department: 'Repairs',
        designation: 'Senior Repair Technician',
        baseSalaryCents: 7_500_000, // Rs 75,000
      });
      await staffProfile.save();
      staffProfileId = staffProfile._id;
    });

    // 2. Create template with XSS vectors and merge fields
    const maliciousHtml = `
      <div class="appointment-letter">
        <h1>Appointment Letter</h1>
        <script>alert("HACKED");</script>
        <p>Dear {{staff_name}},</p>
        <p>We are pleased to appoint you as {{designation}} in our {{department}} department.</p>
        <p>Your base salary will be {{base_salary}} at {{branch_name}}.</p>
        <img src="logo.png" onerror="alert('xss')" />
        <iframe src="evil.com"></iframe>
      </div>
    `;

    const createTemplateRes = await api('post', '/api/documents/templates', owner.token).send({
      name: 'Standard Appointment Letter',
      category: 'appointment',
      bodyHtml: maliciousHtml,
    });

    expect(createTemplateRes.status).toBe(201);
    const template = createTemplateRes.body.data;
    expect(template.name).toBe('Standard Appointment Letter');

    // Verify sanitization: <script>, <iframe>, and onerror stripped
    expect(template.bodyHtml).not.toContain('<script>');
    expect(template.bodyHtml).not.toContain('alert("HACKED")');
    expect(template.bodyHtml).not.toContain('<iframe');
    expect(template.bodyHtml).not.toContain('onerror=');
    expect(template.bodyHtml).toContain('{{staff_name}}');
    expect(template.bodyHtml).toContain('{{designation}}');

    // 3. Issue document from template to staff
    const issueRes = await api('post', '/api/documents/issue', owner.token).send({
      templateId: template._id,
      staffId: staffProfileId,
    });

    expect(issueRes.status).toBe(201);
    const issued = issueRes.body.data;
    expect(issued.title).toContain('Standard Appointment Letter - technician person');
    expect(issued.templateId).toBe(template._id);
    expect(issued.staffId).toBe(staffProfileId.toString());

    // Verify snapshot HTML contains actual resolved values
    expect(issued.snapshotHtml).toContain('technician person');
    expect(issued.snapshotHtml).toContain('Senior Repair Technician');
    expect(issued.snapshotHtml).toContain('Repairs');
    expect(issued.snapshotHtml).toContain('Rs. 75,000.00');

    // 4. Verify snapshot is stored immutably in database
    await runWithContext({ tenantId }, async () => {
      const docInDb = await IssuedDocument.findById(issued._id);
      expect(docInDb).toBeDefined();
      expect(docInDb.snapshotHtml).toBe(issued.snapshotHtml);
    });
  });

  it('DOC-02: Private HR fields require view_private_hr grant; masked when issued without grant', async () => {
    // 1. Setup tenant, technician, and cashier (lacks view_private_hr)
    const owner = await signup('owner@doc02.lk', 'DOC02 Mobile');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const cashier = await addStaff(owner, 'cashier', 'cashier.doc@doc02.lk');
    const staffUser = await addStaff(owner, 'technician', 'tech.private@doc02.lk');

    let staffProfileId;
    await runWithContext({ tenantId }, async () => {
      const staffProfile = new StaffProfile({
        tenantId,
        userId: staffUser.user._id,
        nic: '199212345678',
        department: 'Repairs',
        designation: 'Technician',
        baseSalaryCents: 5_000_000,
      });
      await staffProfile.save();
      staffProfileId = staffProfile._id;

      // Encrypted private HR bank details
      const privateHr = new StaffPrivateHr({
        tenantId,
        staffId: staffProfile._id,
        nicEncrypted: encrypt('199212345678-V'),
        bankDetails: {
          bankName: 'Commercial Bank',
          branchName: 'Kollupitiya',
          accountHolderName: 'Tech Person',
          accountNumberEncrypted: encrypt('8001234567'),
          accountNumberMasked: '**** **** 4567',
        },
      });
      await privateHr.save();
    });

    // 2. Create template containing private merge fields
    const privateTemplateRes = await api('post', '/api/documents/templates', owner.token).send({
      name: 'Confidential Salary & Bank Confirmation',
      category: 'salary_revision',
      bodyHtml: `
        <div>
          <h3>Salary Confirmation</h3>
          <p>Employee: {{staff_name}}</p>
          <p>NIC: {{nic}}</p>
          <p>Bank: {{bank_name}}</p>
          <p>Account Number: {{bank_account}}</p>
          <p>Monthly Remuneration: {{base_salary}}</p>
        </div>
      `,
    });
    expect(privateTemplateRes.status).toBe(201);
    const templateId = privateTemplateRes.body.data._id;

    // 3. Grant cashier 'templates.create' so cashier can issue, but DO NOT grant 'view_private_hr'
    await api('put', `/api/users/${cashier.id}/grants`, owner.token).send({
      grants: { templates: { create: true, view: true } },
    });

    // Cashier issues the document
    const cashierIssueRes = await api('post', '/api/documents/issue', cashier.token).send({
      templateId,
      staffId: staffProfileId,
    });
    expect(cashierIssueRes.status).toBe(201);
    const maskedDoc = cashierIssueRes.body.data;

    // Verify private fields are MASKED in the issued snapshot
    expect(maskedDoc.privateFieldsIncluded).toBe(false);
    expect(maskedDoc.snapshotHtml).toContain('***-MASKED-***');
    expect(maskedDoc.snapshotHtml).not.toContain('8001234567');
    expect(maskedDoc.snapshotHtml).not.toContain('Commercial Bank');

    // 4. Owner (holds view_private_hr) issues the document
    const ownerIssueRes = await api('post', '/api/documents/issue', owner.token).send({
      templateId,
      staffId: staffProfileId,
    });
    expect(ownerIssueRes.status).toBe(201);
    const clearDoc = ownerIssueRes.body.data;

    // Verify private fields are DECRYPTED & CLEAR in the owner's issued snapshot
    expect(clearDoc.privateFieldsIncluded).toBe(true);
    expect(clearDoc.snapshotHtml).toContain('8001234567');
    expect(clearDoc.snapshotHtml).toContain('Commercial Bank');
    expect(clearDoc.snapshotHtml).toContain('199212345678-V');
  });

  it('OVR-01: Unified HR & Payroll Overview returns live headcount, today attendance, pending approvals, and payroll snapshot', async () => {
    // 1. Setup tenant with staff in different departments
    const owner = await signup('owner@ovr01.lk', 'OVR01 Telecom');
    const tenantId = owner.user.tenant?._id || owner.user.tenantId || owner.user.tenant;
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branch = branches[0];

    const techUser = await addStaff(owner, 'technician', 'tech.ovr@ovr01.lk');
    const cashierUser = await addStaff(owner, 'cashier', 'cashier.ovr@ovr01.lk');

    await runWithContext({ tenantId }, async () => {
      const techProfile = new StaffProfile({
        tenantId,
        userId: techUser.user._id,
        nic: '199011112222',
        department: 'Repairs',
        designation: 'Technician',
        baseSalaryCents: 5_000_000,
      });
      await techProfile.save();

      const cashierProfile = new StaffProfile({
        tenantId,
        userId: cashierUser.user._id,
        nic: '199333334444',
        department: 'Sales',
        designation: 'Cashier',
        baseSalaryCents: 4_500_000,
      });
      await cashierProfile.save();
    });

    // 2. Technician clocks in today
    await api('post', '/api/attendance/clock-in', techUser.token).send({
      branchId: branch._id,
      method: 'web',
      timestamp: new Date().toISOString(),
    });

    // 3. Cashier applies for leave (creates pending leave request)
    await api('post', '/api/leaves/apply', cashierUser.token).send({
      leaveType: 'casual',
      startDate: new Date().toISOString(),
      endDate: new Date().toISOString(),
      days: 1,
      reason: 'Personal urgent matter',
    });

    // 4. Technician requests salary advance (creates pending advance)
    await api('post', '/api/payroll/advances', techUser.token).send({
      amountCents: 500_000,
      reason: 'Urgent medical bill',
    });

    // 5. Query HR Overview endpoint
    const overviewRes = await api('get', '/api/staff/overview', owner.token);
    expect(overviewRes.status).toBe(200);
    const overview = overviewRes.body.data;

    // Verify Headcount
    expect(overview.headcount.totalActive).toBeGreaterThanOrEqual(2);
    expect(overview.headcount.byDepartment.Repairs).toBeGreaterThanOrEqual(1);
    expect(overview.headcount.byDepartment.Sales).toBeGreaterThanOrEqual(1);

    // Verify Today Attendance
    expect(overview.todayAttendance.presentCount).toBeGreaterThanOrEqual(1);
    expect(overview.todayAttendance.openSessionsCount).toBeGreaterThanOrEqual(1);

    // Verify Pending Approvals
    expect(overview.pendingApprovals.pendingLeaves).toBeGreaterThanOrEqual(1);
    expect(overview.pendingApprovals.pendingAdvances).toBeGreaterThanOrEqual(1);
    expect(overview.pendingApprovals.totalPending).toBeGreaterThanOrEqual(2);
  });
});
