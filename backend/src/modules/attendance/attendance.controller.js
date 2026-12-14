import * as attendanceService from './attendance.service.js';

export const clockIn = async (req, res) => {
  const result = await attendanceService.clockIn({
    userId: req.body?.userId || req.auth?.userId,
    branchId: req.body?.branchId || req.auth?.user?.branchIds?.[0],
    method: req.body?.method || 'web',
    coordinates: req.body?.coordinates,
    notes: req.body?.notes,
    timestamp: req.body?.timestamp,
  });
  res.status(200).json({ success: true, message: 'Clocked in successfully', data: result });
};

export const clockOut = async (req, res) => {
  const result = await attendanceService.clockOut({
    userId: req.body?.userId || req.auth?.userId,
    method: req.body?.method || 'web',
    coordinates: req.body?.coordinates,
    notes: req.body?.notes,
    timestamp: req.body?.timestamp,
  });
  res.json({ success: true, message: 'Clocked out successfully', data: result });
};

export const correct = async (req, res) => {
  const result = await attendanceService.correctAttendance({
    recordId: req.params.id,
    newClockIn: req.body?.clockIn,
    newClockOut: req.body?.clockOut,
    reason: req.body?.reason,
    actorId: req.auth?.userId,
  });
  res.json({ success: true, message: 'Attendance record corrected successfully', data: result });
};

export const list = async (req, res) => {
  const result = await attendanceService.listAttendance(req.query);
  res.json({ success: true, ...result });
};

export const createPolicy = async (req, res) => {
  const result = await attendanceService.createPolicy(req.body, req.auth?.userId);
  res.status(201).json({ success: true, message: 'Attendance policy created successfully', data: result });
};

export const listPolicies = async (req, res) => {
  const data = await attendanceService.listPolicies();
  res.json({ success: true, data });
};

export const assignPolicy = async (req, res) => {
  const result = await attendanceService.assignPolicy(req.body, req.auth?.userId);
  res.json({ success: true, message: 'Policy assigned successfully', data: result });
};
