import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff, addBranch } from './api.js';
import AttendanceRecord from '../src/modules/attendance/AttendanceRecord.model.js';
import AttendancePunch from '../src/modules/attendance/AttendancePunch.model.js';
import AttendancePolicy from '../src/modules/attendance/AttendancePolicy.model.js';
import PolicyAssignment from '../src/modules/attendance/PolicyAssignment.model.js';
import LeaveRequest from '../src/modules/attendance/LeaveRequest.model.js';
import LeaveLedger from '../src/modules/attendance/LeaveLedger.model.js';
import { runWithContext } from '../src/core/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

describe('STAGE 3: Attendance, Leaves & Shifts (R10, R11, R12, R13)', () => {
  it('ATT-01: Clock in/out across midnight shift calculates correct hours, does not create duplicate attendance records', async () => {
    // 1. Setup tenant & staff
    const owner = await signup('owner@att01.lk', 'ATT01 Night Hub');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branch = branches[0];
    const technician = await addStaff(owner, 'technician', 'night.tech@att01.lk');

    // 2. Create an overnight shift policy (22:00 to 06:00 next day)
    const policyRes = await api('post', '/api/attendance/policies', owner.token).send({
      name: 'Overnight Shift (10PM - 6AM)',
      shiftStart: '22:00',
      shiftEnd: '06:00',
      isOvernight: true,
      gracePeriodMinutes: 15,
      roundingRule: 'nearest_15',
      overtimeThresholdMinutes: 480, // 8 hours
    });
    expect(policyRes.status).toBe(201);
    const policyId = policyRes.body.data._id;

    // Assign policy to technician
    await api('post', '/api/attendance/policies/assign', owner.token).send({
      policyId,
      userId: technician.user._id,
    });

    // 3. Technician clocks in at 22:00 (10:00 PM on Day 1)
    const clockInTime = new Date('2026-11-10T22:00:00Z');
    const clockInRes = await api('post', '/api/attendance/clock-in', technician.token).send({
      branchId: branch._id,
      method: 'mobile',
      coordinates: { lat: 6.9271, lng: 79.8612 },
      timestamp: clockInTime.toISOString(),
    });
    expect(clockInRes.status).toBe(201);
    expect(clockInRes.body.data.status).toBe('open');
    const recordId = clockInRes.body.data._id;

    // Verify trying to clock in a second time while open is blocked (partial unique index & service guard)
    const duplicateClockIn = await api('post', '/api/attendance/clock-in', technician.token).send({
      branchId: branch._id,
      timestamp: new Date('2026-11-10T22:30:00Z').toISOString(),
    });
    expect(duplicateClockIn.status).toBe(409);
    expect(duplicateClockIn.body.code).toBe('ALREADY_CLOCKED_IN');

    // 4. Technician clocks out at 06:30 (6:30 AM next day across midnight)
    // 8.5 hours total (510 minutes)
    const clockOutTime = new Date('2026-11-11T06:30:00Z');
    const clockOutRes = await api('post', '/api/attendance/clock-out', technician.token).send({
      method: 'mobile',
      timestamp: clockOutTime.toISOString(),
      notes: 'Completed night repair queue',
    });
    expect(clockOutRes.status).toBe(200);
    const session = clockOutRes.body.data;
    expect(session.status).toBe('closed');

    // Exactly 510 minutes worked
    expect(session.rawDurationMinutes).toBe(510);
    // 480 regular minutes (8 hours) + 30 overtime minutes
    expect(session.regularMinutes).toBe(480);
    expect(session.overtimeMinutes).toBe(30);

    // 5. Verify single record persisted without midnight duplication
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const records = await AttendanceRecord.find({ userId: technician.user._id }).lean();
      expect(records.length).toBe(1);
      expect(records[0]._id.toString()).toBe(recordId.toString());

      // Verify immutable raw punch log
      const punches = await AttendancePunch.find({ attendanceId: recordId }).sort({ timestamp: 1 }).lean();
      expect(punches.length).toBe(2);
      expect(punches[0].type).toBe('clock_in');
      expect(punches[1].type).toBe('clock_out');
    });
  });

  it('ATT-02: Apply for leave when balance is insufficient -> rejected by system; apply with sufficient balance -> approved -> balance deducted in ledger', async () => {
    // 1. Setup tenant & staff
    const owner = await signup('owner@att02.lk', 'ATT02 Leave Shop');
    const cashier = await addStaff(owner, 'cashier', 'cashier@att02.lk');

    // 2. Check initial ledger-derived leave balance
    // Standard annual allocation: 14 annual, 7 casual, 14 medical
    const balanceRes = await api('get', `/api/leaves/balance?userId=${cashier.user._id}`, cashier.token);
    expect(balanceRes.status).toBe(200);
    expect(balanceRes.body.data.annual).toBe(14);
    expect(balanceRes.body.data.casual).toBe(7);

    // 3. Test Insufficient Balance Rejection:
    // Cashier attempts to apply for 10 casual days (only 7 available) -> rejected with 400
    const excessiveLeaveRes = await api('post', '/api/leaves/apply', cashier.token).send({
      leaveType: 'casual',
      startDate: '2026-05-01',
      endDate: '2026-05-10',
      days: 10,
      reason: 'Long holiday trip',
    });
    expect(excessiveLeaveRes.status).toBe(400);
    expect(excessiveLeaveRes.body.code).toBe('INSUFFICIENT_LEAVE_BALANCE');
    expect(excessiveLeaveRes.body.message).toMatch(/Insufficient casual leave balance/i);

    // 4. Test Valid Application:
    // Cashier applies for 3 days annual leave (14 available) -> accepted
    const validLeaveRes = await api('post', '/api/leaves/apply', cashier.token).send({
      leaveType: 'annual',
      startDate: '2026-06-01',
      endDate: '2026-06-03',
      days: 3,
      reason: 'Family event',
    });
    expect(validLeaveRes.status).toBe(201);
    expect(validLeaveRes.body.data.status).toBe('pending');
    const requestId = validLeaveRes.body.data._id;

    // 5. Manager/Owner approves the leave
    const approveRes = await api('post', `/api/leaves/${requestId}/approve`, owner.token).send({
      reason: 'Approved, coverage arranged',
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('approved');

    // 6. Verify ledger-derived balance deduction:
    // Annual balance is now 14 - 3 = 11 days
    const balanceAfterApproval = await api('get', `/api/leaves/balance?userId=${cashier.user._id}`, cashier.token);
    expect(balanceAfterApproval.status).toBe(200);
    expect(balanceAfterApproval.body.data.annual).toBe(11);

    // Check LeaveLedger entries in DB directly
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const entries = await LeaveLedger.find({ userId: cashier.user._id, leaveType: 'annual' }).sort({ createdAt: 1 }).lean();
      expect(entries.length).toBe(2);
      expect(entries[0].entryType).toBe('allocation');
      expect(entries[0].days).toBe(14);
      expect(entries[1].entryType).toBe('taken');
      expect(entries[1].days).toBe(-3);
    });

    // 7. Test Leave Cancellation & Balance Reversal:
    // Cancelling approved leave restores the balance back to 14
    const cancelRes = await api('post', `/api/leaves/${requestId}/cancel`, owner.token).send({
      reason: 'Event rescheduled',
    });
    expect(cancelRes.status).toBe(200);

    const balanceAfterCancel = await api('get', `/api/leaves/balance?userId=${cashier.user._id}`, cashier.token);
    expect(balanceAfterCancel.body.data.annual).toBe(14);

    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const entries = await LeaveLedger.find({ userId: cashier.user._id, leaveType: 'annual' }).sort({ createdAt: 1 }).lean();
      expect(entries.length).toBe(3);
      expect(entries[2].entryType).toBe('cancelled');
      expect(entries[2].days).toBe(3); // +3 reversal
    });
  });

  it('R10: Split shifts on same calendar day, corrections trail, and decision history', async () => {
    const owner = await signup('owner@r10.lk', 'R10 Retail Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branch = branches[0];
    const cashier = await addStaff(owner, 'cashier', 'split.cashier@r10.lk');

    // 1. Shift 1 (Morning split: 09:00 - 13:00)
    await api('post', '/api/attendance/clock-in', cashier.token).send({
      branchId: branch._id,
      timestamp: '2026-11-12T09:00:00Z',
    });
    const out1 = await api('post', '/api/attendance/clock-out', cashier.token).send({
      timestamp: '2026-11-12T13:00:00Z',
    });
    expect(out1.status).toBe(200);
    expect(out1.body.data.rawDurationMinutes).toBe(240);

    // 2. Shift 2 (Evening split on SAME day: 16:00 - 20:00)
    // SPlit shift works cleanly because previous session was closed
    const in2 = await api('post', '/api/attendance/clock-in', cashier.token).send({
      branchId: branch._id,
      timestamp: '2026-11-12T16:00:00Z',
    });
    expect(in2.status).toBe(201);

    const out2 = await api('post', '/api/attendance/clock-out', cashier.token).send({
      timestamp: '2026-11-12T20:00:00Z',
    });
    expect(out2.status).toBe(200);
    expect(out2.body.data.rawDurationMinutes).toBe(240);
    const shift2Id = out2.body.data._id;

    // Both sessions exist on the same day for this user
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const records = await AttendanceRecord.find({ userId: cashier.user._id }).sort({ clockIn: 1 }).lean();
      expect(records.length).toBe(2);
      expect(records[0].rawDurationMinutes).toBe(240);
      expect(records[1].rawDurationMinutes).toBe(240);
    });

    // 3. Manager performs manual Attendance Correction (R10)
    // Staff actually stayed until 20:30 due to register reconciliation
    const correctRes = await api('put', `/api/attendance/${shift2Id}/correct`, owner.token).send({
      clockIn: '2026-11-12T16:00:00Z',
      clockOut: '2026-11-12T20:30:00Z',
      reason: 'End-of-day register cash float reconciliation',
    });
    expect(correctRes.status).toBe(200);
    expect(correctRes.body.data.status).toBe('corrected');
    expect(correctRes.body.data.rawDurationMinutes).toBe(270);

    // Verify correction history trail
    await runWithContext({ tenantId: owner.user.tenant._id }, async () => {
      const correctedDoc = await AttendanceRecord.findById(shift2Id).lean();
      expect(correctedDoc.corrections.length).toBe(1);
      expect(correctedDoc.corrections[0].reason).toBe('End-of-day register cash float reconciliation');
      expect(String(correctedDoc.corrections[0].correctedBy)).toBe(String(owner.user._id));
    });
  });

  it('R13: Team leave calendar view returns scheduled leaves for management', async () => {
    const owner = await signup('owner@r13.lk', 'R13 Shop');
    const branches = (await api('get', '/api/branches', owner.token)).body.data;
    const branch = branches[0];
    const tech = await addStaff(owner, 'technician', 'tech@r13.lk');

    // Apply & approve leave
    const leaveRes = await api('post', '/api/leaves/apply', tech.token).send({
      leaveType: 'annual',
      startDate: '2026-11-15',
      endDate: '2026-11-17',
      days: 3,
      reason: 'Attending technical workshop',
    });
    const reqId = leaveRes.body.data._id;
    await api('post', `/api/leaves/${reqId}/approve`, owner.token).send({ reason: 'Approved' });

    // Fetch team calendar
    const calRes = await api('get', '/api/leaves/calendar?month=11&year=2026', owner.token);
    expect(calRes.status).toBe(200);
    expect(calRes.body.data.length).toBe(1);
    expect(calRes.body.data[0].userId.email).toBe('tech@r13.lk');
    expect(calRes.body.data[0].days).toBe(3);
  });
});
