import User from './User.model.js';
import * as svc from './users.service.js';
import { str, escapeRegex, pageParams, isId } from '../../core/validate.js';
import { badRequest, forbidden } from '../../core/errors.js';
import { setPosPin as staffSetPosPin, verifyPosPin as staffVerifyPosPin } from '../staff/staff.service.js';

export const list = async (req, res) => {
  const filter = {};
  const search = str(req.query.search);
  if (search) {
    const re = { $regex: escapeRegex(search), $options: 'i' };
    filter.$or = [{ name: re }, { email: re }, { phone: re }];
  }
  if (req.query.status === 'active') filter.isActive = true;
  if (req.query.status === 'inactive') filter.isActive = false;
  if (req.query.roleId && isId(req.query.roleId)) filter.roleId = req.query.roleId;
  if (req.query.branchId && isId(req.query.branchId)) filter.branchIds = req.query.branchId;

  const { page, limit, skip } = pageParams(req.query);
  const [data, total] = await Promise.all([
    User.find(filter).populate('roleId', 'name key').sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, page, limit, total, data });
};

export const get = async (req, res) => res.json({ success: true, data: await svc.getUser(req.params.id) });

export const create = async (req, res) => {
  const { user } = svc.inviteUser(req.body);
  res.status(201).json({ success: true, message: 'Invitation created', data: user });
};

export const update = async (req, res) => res.json({ success: true, data: await svc.updateUser(req.params.id, req.body) });

export const deactivate = async (req, res) => res.json({ success: true, data: await svc.setActive(req.params.id, false) });
export const activate = async (req, res) => res.json({ success: true, data: await svc.setActive(req.params.id, true) });

export const getEffectivePermissions = async (req, res) => {
  const data = await svc.getEffectivePermissions(req.params.id);
  res.json({ success: true, data });
};

export const updateGrants = async (req, res) => {
  const data = await svc.updateGrants(req.params.id, req.body, req.auth);
  res.json({ success: true, message: 'User grants updated', data });
};

// POST /api/users/verify-pin { pin, special? }: the PIN is only ever read from the body.
export const verifyPin = async (req, res) => {
  if (req.query.pin !== undefined) throw badRequest('Send the PIN in the request body');
  const pin = str(req.body?.pin);
  if (!pin || !/^\d{4,6}$/.test(pin)) throw badRequest('Approval PIN must be 4 to 6 digits');
  const special = str(req.body.special) || undefined;
  const result = await svc.verifyApprovalPin({ tenantId: req.auth.tenantId, requestedBy: req.auth.userId, pin, special });
  if (!result) throw forbidden('Invalid approval PIN', 'INVALID_PIN');
  res.json({ success: true, data: result });
};

export const setPosPin = async (req, res) => {
  const targetUserId = req.params.id || req.body?.userId || req.auth?.userId;
  const result = await staffSetPosPin(
    targetUserId,
    { pin: req.body?.pin, confirmPin: req.body?.confirmPin },
    req.auth?.userId
  );
  res.json(result);
};

export const verifyPosPin = async (req, res) => {
  const result = await staffVerifyPosPin({
    sessionUserId: req.auth?.userId,
    targetUserId: req.body?.userId || req.auth?.userId,
    pin: req.body?.pin,
  });
  res.json({ success: true, ...result });
};
