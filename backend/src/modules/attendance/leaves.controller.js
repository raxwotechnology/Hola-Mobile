import * as leavesService from './leaves.service.js';

export const getBalance = async (req, res) => {
  const targetUserId = req.query.userId || req.auth?.userId;
  const year = req.query?.year ? Number(req.query.year) : new Date().getFullYear();
  const balances = await leavesService.getLeaveBalance({ userId: targetUserId, year });
  res.json({ success: true, data: balances });
};

export const apply = async (req, res) => {
  const request = await leavesService.applyLeave(req.body, req.auth?.userId);
  res.status(201).json({ success: true, message: 'Leave application submitted successfully', data: request });
};

export const approve = async (req, res) => {
  const request = await leavesService.approveLeave(req.params.id, req.auth?.userId, req.body?.reason);
  res.json({ success: true, message: 'Leave request approved and deducted from ledger', data: request });
};

export const reject = async (req, res) => {
  const request = await leavesService.rejectLeave(req.params.id, req.auth?.userId, req.body?.reason);
  res.json({ success: true, message: 'Leave request rejected', data: request });
};

export const cancel = async (req, res) => {
  const request = await leavesService.cancelLeave(req.params.id, req.auth?.userId, req.body?.reason);
  res.json({ success: true, message: 'Leave request cancelled', data: request });
};

export const list = async (req, res) => {
  const result = await leavesService.listLeaveRequests(req.query);
  res.json({ success: true, ...result });
};

export const calendar = async (req, res) => {
  const data = await leavesService.getTeamLeaveCalendar(req.query);
  res.json({ success: true, data });
};
