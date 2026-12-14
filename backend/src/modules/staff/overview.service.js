import StaffProfile from './StaffProfile.model.js';
import User from '../users/User.model.js';
import Branch from '../branches/Branch.model.js';
import AttendanceRecord from '../attendance/AttendanceRecord.model.js';
import LeaveRequest from '../attendance/LeaveRequest.model.js';
import SalaryAdvance from '../payroll/SalaryAdvance.model.js';
import PayrollRun from '../payroll/PayrollRun.model.js';

/**
 * R96 Unified HR & Payroll Overview Dashboard Service
 */
export async function getHrOverview({ tenantId, branchId = null }) {
  // 1. Headcount & Distribution
  const staffQuery = { tenantId };
  const allStaff = await StaffProfile.find(staffQuery).populate('userId');

  let activeStaff = allStaff.filter((s) => s.userId && s.userId.isActive != false);
  if (branchId) {
    activeStaff = activeStaff.filter((s) =>
      s.userId.branchIds?.some((b) => b.toString() === branchId.toString())
    );
  }

  const byDepartment = {};
  for (const s of activeStaff) {
    const dept = s.department || 'Other';
    byDepartment[dept] = (byDepartment[dept] || 0) + 1;
  }

  const branches = await Branch.find({ tenantId });
  const byBranch = branches.map((b) => {
    const count = activeStaff.filter((s) =>
      s.userId.branchIds?.some((bid) => bid.toString() === b._id.toString())
    ).length;
    return { branchId: b._id, branchName: b.name, count };
  });

  // 2. Today's Attendance
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  const endOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

  const attQuery = {
    tenantId,
    clockIn: { $gte: startOfDay, $lte: endOfDay },
  };
  if (branchId) attQuery.branchId = branchId;

  const todayRecords = await AttendanceRecord.find(attQuery);
  const presentCount = todayRecords.length;
  const openSessionsCount = todayRecords.filter((r) => r.status === 'open').length;

  // On leave today
  const leaveQuery = {
    tenantId,
    status: 'approved',
    startDate: { $lte: endOfDay },
    endDate: { $gt: startOfDay },
  };
  const onLeaveRecords = await LeaveRequest.find(leaveQuery);
  const onLeaveCount = onLeaveRecords.length;

  // 3. Pending Approvals Badge Counts
  const pendingLeaves = await LeaveRequest.countDocuments({ tenantId, status: 'pending' });
  const pendingAdvances = await SalaryAdvance.countDocuments({ tenantId, status: 'pending' });
  const draftPayrollRuns = await PayrollRun.countDocuments({
    tenantId,
    status: { $in: ['draft', 'review'] },
  });

  // 4. Current Month Payroll Snapshot
  const currentPeriod = now.toISOString().substring(0, 7);
  const latestRun = await PayrollRun.findOne({
    tenantId,
    status: { $ne: 'reversed' },
  }).sort({ period: -1, createdAt: -1 });

  return {
    headcount: {
      totalActive: activeStaff.length,
      byDepartment,
      byBranch,
    },
    todayAttendance: {
      presentCount,
      openSessionsCount,
      onLeaveCount,
      date: startOfDay.toISOString().substring(0, 10),
    },
    pendingApprovals: {
      pendingLeaves,
      pendingAdvances,
      draftPayrollRuns,
      totalPending: pendingLeaves + pendingAdvances + draftPayrollRuns,
    },
    payrollSnapshot: latestRun
      ? {
          runId: latestRun._id,
          period: latestRun.period,
          status: latestRun.status,
          grossCents: latestRun.totals?.grossCents || 0,
          netPayCents: latestRun.totals?.netPayCents || 0,
          advancesDeductedCents: latestRun.totals?.advancesDeductedCents || 0,
          paidAt: latestRun.paidAt,
        }
      : null,
  };
}
