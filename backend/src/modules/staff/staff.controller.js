import * as staffService from './staff.service.js';
import * as overviewService from './overview.service.js';
import { can, RESOURCES } from '../../core/permissions.js';
import { getContext } from '../../core/tenantContext.js';

export const getOverview = async (req, res) => {
  const tenantId = req.auth?.tenantId || getContext().tenantId;
  const data = await overviewService.getHrOverview({
    tenantId,
    branchId: req.query.branchId || null,
  });
  res.json({ success: true, data });
};

export const create = async (req, res) => {
  const staff = await staffService.createStaff(req.body, req.auth?.userId);
  res.status(201).json({ success: true, message: 'Staff member created successfully', data: staff });
};

export const list = async (req, res) => {
  const result = await staffService.listStaff(req.query);
  res.json({ success: true, ...result });
};

export const get = async (req, res) => {
  const canViewPrivateHr = can(req.auth, 'view_private_hr', null, RESOURCES.PRIVATE_HR);
  const staff = await staffService.getStaff(req.params.id, canViewPrivateHr);
  res.json({ success: true, data: staff });
};

export const update = async (req, res) => {
  const staff = await staffService.updateStaff(req.params.id, req.body, req.auth?.userId);
  res.json({ success: true, message: 'Staff member updated successfully', data: staff });
};

export const deactivate = async (req, res) => {
  const result = await staffService.deactivateStaff(req.params.id, req.body?.reason, req.auth?.userId);
  res.json(result);
};

export const activate = async (req, res) => {
  const result = await staffService.activateStaff(req.params.id, req.auth?.userId);
  res.json(result);
};

export const getPrivateHr = async (req, res) => {
  const data = await staffService.getPrivateHr(req.params.id, req.auth?.userId);
  console.log('DEBUG', data);
  res.json({ success: true, data });
};

export const updatePrivateHr = async (req, res) => {
  const result = await staffService.updatePrivateHr(req.params.id, req.body, req.auth?.userId);
  res.json(result);
};

export const getHistory = async (req, res) => {
  const data = await staffService.getStaffHistory(req.params.id);
  res.json({ success: true, data });
};

export const setPosPin = async (req, res) => {
  const targetUserId = req.params.userId || req.body?.userId || req.auth?.userId;
  const result = await staffService.setPosPin(
    targetUserId,
    { pin: req.body?.pin, confirmPin: req.body?.confirmPin },
    req.auth?.userId
  );
  res.json(result);
};

export const verifyPosPin = async (req, res) => {
  const result = await staffService.verifyPosPin({
    sessionUserId: req.auth?.userId,
    targetUserId: req.body?.userId || req.auth?.userId,
    pin: req.body?.pin,
  });
  res.json({ success: true, ...result });
};
