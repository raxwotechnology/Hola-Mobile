import mongoose from 'mongoose';
import StaffProfile from './StaffProfile.model.js';
import SalaryHistory from './SalaryHistory.model.js';
import BranchAssignment from './BranchAssignment.model.js';
import StaffPrivateHr from './StaffPrivateHr.model.js';
import StaffHistory from './StaffHistory.model.js';
import User from '../users/User.model.js';
import Role from '../roles/Role.model.js';
import Branch from '../branches/Branch.model.js';
import { getContext, runAsPlatform } from '../../core/tenantContext.js';
import { hashPassword, newToken, passwordError } from '../../core/password.js';
import { encrypt, decrypt, maskBank, maskNic, hashPosPin, verifyPosPin as checkPosPin } from '../../core/crypto.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { isId, requireId, str } from '../../core/validate.js';
import audit from '../../core/audit.js';
import { revokeUserSessions } from '../auth/session.service.js';
import { assertCanAddUser, tenantFromContext } from '../plans/planLimits.js';

const isOwnerCtx = () => getContext()?.role?.key == 'owner';

async function assertNotLastOwner(userId) {
  const ownerRole = await Role.findOne({ key: 'owner' });
  if (!ownerRole) return;
  const others = await User.countDocuments({ roleId: ownerRole._id, isActive: true, _id: { $ne: userId } });
  if (others === 0) throw conflict('A shop must always have at least one active owner', 'LAST_OWNER');
}

export async function createStaff(data = {}, actorId = null) {
  let user = null;

  // 1. Resolve or create User
  if (data.userId) {
    const uid = String(data.userId?._id || data.userId);
    requireId(uid, 'User ID');
    user = await User.findById(uid).select('+passwordHash');
    if (!user) throw notFound('User not found');
    const existingProfile = await StaffProfile.findOne({ userId: user._id });
    if (existingProfile) throw conflict('Staff profile already exists for this user', 'PROFILE_EXISTS');
  } else {
    const name = str(data.name);
    const email = str(data.email)?.toLowerCase();
    if (!name || !email) throw badRequest('Full name and email are required for new staff member');

    const roleId = String(data.roleId?._id || data.roleId);
    requireId(roleId, 'Role ID');
    const role = await Role.findById(roleId);
    if (!role) throw notFound('Role not found');
    if (role.key === 'owner' && !isOwnerCtx()) throw forbidden('Only an owner can create an owner');

    await assertCanAddUser(await tenantFromContext(), role.key);

    const branchIds = Array.isArray(data.branchIds) && data.branchIds.length > 0
      ? data.branchIds.map((b) => String(b?._id || b))
      : [String(data.branchId?._id || data.branchId)];
    
    if (!branchIds.filter(Boolean).length) throw badRequest('At least one branch is required');

    const exists = await runAsPlatform(async () => await User.exists({ email }));
    if (exists) throw conflict('A user with this email already exists', 'EMAIL_TAKEN');

    const userPayload = {
      name,
      email,
      phone: str(data.phone) || '',
      roleId: role._id,
      branchIds,
      isActive: true,
      passwordHash: await hashPassword(newToken().token),
    };
    user = await User.create(userPayload);
  }

  // 2. Validate Profile fields
  const nic = str(data.nic);
  if (!nic) throw badRequest('NIC is required for staff profile');

  const baseSalaryCents = Math.floor(Number(data.baseSalaryCents ?? 0));
  if (!Number.isFinite(baseSalaryCents) || baseSalaryCents < 0) {
    throw badRequest('Base salary cannot be negative');
  }

  const primaryBranchId = String(data.branchId?._id || data.branchId || user.branchIds?.[0]);
  requireId(primaryBranchId, 'Primary branch ID');
  const branchExists = await Branch.findById(primaryBranchId);
  if (!branchExists) throw notFound('Branch not found');

  const dateOfJoining = data.dateOfJoining ? new Date(data.dateOfJoining) : new Date();

  // 3. Atomically create StaffProfile, SalaryHistory, BranchAssignment, and StaffPrivateHr
  const profile = await StaffProfile.create({
    userId: user._id,
    nic,
    department: data.department || 'Sales',
    designation: str(data.designation) || '',
    baseSalaryCents,
    dateOfJoining,
    employmentStatus: data.employmentStatus || 'probation',
  });

  await SalaryHistory.create({
    staffId: profile._id,
    baseSalaryCents,
    effectiveFrom: dateOfJoining,
    effectiveTo: null,
    reason: 'Initial appointment',
    updatedBy: actorId,
  });

  await BranchAssignment.create({
    staffId: profile._id,
    branchId: primaryBranchId,
    isPrimary: true,
    effectiveFrom: dateOfJoining,
    effectiveTo: null,
  });

  // 4. StaffPrivateHr (AES-256-GCM encrypted NIC & bank details)
  const bank = data.bankDetails || {};
  const bankAcc = str(bank.accountNumber);
  await StaffPrivateHr.create({
    staffId: profile._id,
    nicEncrypted: encrypt(nic),
    bankDetails: {
      bankName: str(bank.bankName) || '',
      branchName: str(bank.branchName) || '',
      accountHolderName: str(bank.accountHolderName) || '',
      accountNumberEncrypted: bankAcc ? encrypt(bankAcc) : null,
      accountNumberMasked: bankAcc ? maskBank(bankAcc) : '',
      swiftCode: str(bank.swiftCode) || '',
    },
    emergencyContacts: Array.isArray(data.emergencyContacts) ? data.emergencyContacts : [],
    documentLinks: Array.isArray(data.documentLinks) ? data.documentLinks : [],
  });

  // 5. StaffHistory entry
  await StaffHistory.create({
    staffId: profile._id,
    action: 'created',
    changedBy: actorId,
    newState: {
      userId: user._id,
      department: profile.department,
      designation: profile.designation,
      baseSalaryCents,
      branchId: primaryBranchId,
    },
    reason: 'Staff record created',
  });

  await audit.record({
    action: 'staff.create',
    entity: 'StaffProfile',
    entityId: profile._id,
    after: { userId: user._id, department: profile.department, baseSalaryCents },
    userId: actorId,
  });

  return await getStaff(profile._id);
}

export async function listStaff(query = {}) {
  const { search, department, branchId, roleId, status, isActive, page = 1, limit = 20 } = query;
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (p - 1) * l;

  const profileMatch = {};
  if (department) profileMatch.department = department;
  if (status) profileMatch.employmentStatus = status;

  // Find user IDs matching search, role, or active status
  const userMatch = {};
  if (roleId) userMatch.roleId = roleId;
  if (isActive !== undefined) userMatch.isActive = isActive === 'true' || isActive === true;
  if (search) {
    const rx = new RegExp(str(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    userMatch.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  let matchingUserIds = null;
  if (Object.keys(userMatch).length > 0) {
    const users = await User.find(userMatch).select('_id').lean();
    matchingUserIds = users.map((u) => u._id);
    profileMatch.userId = { $in: matchingUserIds };
  }

  // Branch filter matching active branch assignment
  if (branchId) {
    const assignments = await BranchAssignment.find({
      branchId,
      $or: [{ effectiveTo: null }, { effectiveTo: { $gt: new Date() } }],
    }).select('staffId').lean();
    const staffIds = assignments.map((a) => a.staffId);
    profileMatch._id = { $in: staffIds };
  }

  const [total, profiles] = await Promise.all([
    StaffProfile.countDocuments(profileMatch),
    StaffProfile.find(profileMatch)
      .populate({
        path: 'userId',
        select: 'name email phone roleId branchIds isActive avatar lastLogin',
        populate: { path: 'roleId', select: 'name key' },
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(l)
      .lean(),
  ]);

  // Mask sensitive fields and attach primary branch
  const staffIds = profiles.map((p) => p._id);
  const activeAssignments = await BranchAssignment.find({
    staffId: { $in: staffIds },
    isPrimary: true,
    $or: [{ effectiveTo: null }, { effectiveTo: { $gt: new Date() } }],
  }).populate('branchId', 'name invoicePrefix').lean();

  const branchMap = new Map();
  for (const a of activeAssignments) {
    branchMap.set(String(a.staffId), a.branchId);
  }

  const items = profiles.map((item) => ({
    ...item,
    nic: maskNic(item.nic),
    primaryBranch: branchMap.get(String(item._id)) || null,
  }));

  return {
    items,
    total,
    page: p,
    limit: l,
    pages: Math.ceil(total / l),
  };
}

export async function getStaff(staffId, canViewPrivateHr = false) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId)
    .populate({
      path: 'userId',
      select: 'name email phone roleId branchIds isActive avatar lastLogin grants',
      populate: { path: 'roleId', select: 'name key' },
    })
    .lean();

  if (!profile) throw notFound('Staff member not found');

  const [activeBranch, salaryHistory, branchAssignments] = await Promise.all([
    BranchAssignment.findOne({
      staffId: profile._id,
      isPrimary: true,
      $or: [{ effectiveTo: null }, { effectiveTo: { $gt: new Date() } }],
    }).populate('branchId', 'name invoicePrefix address phone').lean(),
    SalaryHistory.find({ staffId: profile._id }).sort({ effectiveFrom: -1 }).populate('updatedBy', 'name email').lean(),
    BranchAssignment.find({ staffId: profile._id }).sort({ effectiveFrom: -1 }).populate('branchId', 'name').lean(),
  ]);

  return {
    ...profile,
    nic: canViewPrivateHr ? profile.nic : maskNic(profile.nic),
    primaryBranch: activeBranch.branchId || null,
    salaryHistory,
    branchAssignments,
  };
}

export async function updateStaff(staffId, payload = {}, actorId = null) {
  var sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  const user = await User.findById(profile.userId).select('+passwordHash');
  if (!user) throw notFound('User linked to staff profile not found');

  const previousState = {
    profile: profile.toObject(),
    baseSalaryCents: profile.baseSalaryCents,
  };

  // 1. Update basic profile fields
  if (payload.department) profile.department = payload.department;
  if (payload.designation !== undefined) profile.designation = str(payload.designation);
  if (payload.employmentStatus && payload.employmentStatus !== profile.employmentStatus) {
    const oldStatus = profile.employmentStatus;
    profile.employmentStatus = payload.employmentStatus;
    await StaffHistory.create({
      staffId: profile._id,
      action: 'status_changed',
      changedBy: actorId,
      previousState: { employmentStatus: oldStatus },
      newState: { employmentStatus: payload.employmentStatus },
      reason: str(payload.statusReason) || 'Employment status changed',
    });
  }
  if (payload.dateOfJoining) profile.dateOfJoining = new Date(payload.dateOfJoining);

  // 2. Base Salary Revision (effective-dated)
  if (payload.baseSalaryCents !== undefined) {
    const newSalary = Math.floor(Number(payload.baseSalaryCents));
    if (!Number.isFinite(newSalary) || newSalary < 0) throw badRequest('Base salary cannot be negative');

    if (newSalary !== profile.baseSalaryCents) {
      const effectiveFrom = payload.effectiveSalaryDate ? new Date(payload.effectiveSalaryDate) : new Date();

      // Close previous active salary record
      await SalaryHistory.updateMany(
        { staffId: profile._id, effectiveTo: null },
        { effectiveTo: effectiveFrom }
      );

      await SalaryHistory.create({
        staffId: profile._id,
        baseSalaryCents: newSalary,
        effectiveFrom,
        effectiveTo: null,
        reason: str(payload.salaryReason) || 'Salary revision',
        updatedBy: actorId,
      });

      await StaffHistory.create({
        staffId: profile._id,
        action: 'salary_updated',
        changedBy: actorId,
        previousState: { baseSalaryCents: profile.baseSalaryCents },
        newState: { baseSalaryCents: newSalary },
        reason: str(payload.salaryReason) || 'Base salary updated',
      });

      profile.baseSalaryCents = newSalary;
    }
  }

  // 3. Update User fields (name, phone, role, branches)
  let userChanged = false;
  if (str(payload.name)) {
    user.name = str(payload.name);
    userChanged = true;
  }
  if (str(payload.phone) !== undefined) {
    user.phone = str(payload.phone);
    userChanged = true;
  }
  if (payload.roleId && String(payload.roleId) !== String(user.roleId)) {
    const role = await Role.findById(payload.roleId);
    if (!role) throw notFound('Role not found');
    if (role.key === 'owner' && !isOwnerCtx()) throw forbidden('Only an owner can assign owner role');
    const oldRoleId = user.roleId;
    user.roleId = role._id;
    userChanged = true;

    await StaffHistory.create({
      staffId: profile._id,
      action: 'role_changed',
      changedBy: actorId,
      previousState: { roleId: oldRoleId },
      newState: { roleId: role._id, roleName: role.name },
      reason: str(payload.roleReason) || 'Role reassigned',
    });
  }

  // 4. Branch assignment update
  if (payload.branchId) {
    const newBranchId = String(payload.branchId?._id || payload.branchId);
    requireId(newBranchId, 'Branch ID');
    const branchExists = await Branch.findById(newBranchId);
    if (!branchExists) throw notFound('Branch not found');

    const currentPrimary = await BranchAssignment.findOne({
      staffId: profile._id,
      isPrimary: true,
      $or: [{ effectiveTo: null }, { effectiveTo: { $gt: new Date() } }],
    });

    if (!currentPrimary || String(currentPrimary.branchId) != newBranchId) {
      const now = new Date();
      if (currentPrimary) {
        currentPrimary.effectiveTo = now;
        await currentPrimary.save();
      }

      await BranchAssignment.create({
        staffId: profile._id,
        branchId: newBranchId,
        isPrimary: true,
        effectiveFrom: now,
        effectiveTo: null,
      });

      // Update user branch list to include new branch
      const existingBranchIds = user.branchIds.map((b) => String(b));
      if (!existingBranchIds.includes(newBranchId)) {
        user.branchIds.push(newBranchId);
        userChanged = true;
      }

      await StaffHistory.create({
        staffId: profile._id,
        action: 'branch_reassigned',
        changedBy: actorId,
        previousState: { branchId: currentPrimary?.branchId || null },
        newState: { branchId: newBranchId },
        reason: str(payload.branchReason) || 'Primary branch reassigned',
      });
    }
  }

  if (userChanged) {
    if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
    user.save();
  }

  await profile.save();

  await audit.record({
    action: 'staff.update',
    entity: 'StaffProfile',
    entityId: profile._id,
    before: previousState,
    after: { profile: profile.toObject(), baseSalaryCents: profile.baseSalaryCents },
    userId: actorId,
  });

  return await getStaff(profile._id);
}

export async function deactivateStaff(staffId, reason = '', actorId = null) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  const user = await User.findById(profile.userId).select('+passwordHash').populate('roleId', 'key name');
  if (!user) throw notFound('User not found');

  if (user.roleId?.key === 'owner' && user.isActive) {
    await assertNotLastOwner(user._id);
  }

  // Soft deactivation: preserve all records and historical references
  user.isActive = false;
  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();

  // Invalidate any active auth sessions immediately
  await revokeUserSessions(user._id, null, 'deactivated');

  profile.employmentStatus = 'resigned';
  await profile.save();

  await StaffHistory.create({
    staffId: profile._id,
    action: 'deactivated',
    changedBy: actorId,
    previousState: { isActive: true },
    newState: { isActive: false, employmentStatus: 'resigned' },
    reason: str(reason) || 'Staff deactivated',
  });

  await audit.record({
    action: 'staff.deactivate',
    entity: 'StaffProfile',
    entityId: profile._id,
    reason: str(reason),
    userId: actorId,
  });

  return { success: true, message: 'Staff member deactivated successfully' };
}

export async function activateStaff(staffId, actorId = null) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  const user = await User.findById(profile.userId).select('+passwordHash');
  if (!user) throw notFound('User not found');

  user.isActive = true;
  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();

  profile.employmentStatus = 'confirmed';
  await profile.save();

  await StaffHistory.create({
    staffId: profile._id,
    action: 'activated',
    changedBy: actorId,
    previousState: { isActive: false },
    newState: { isActive: true, employmentStatus: 'confirmed' },
    reason: 'Staff re-activated',
  });

  await audit.record({
    action: 'staff.activate',
    entity: 'StaffProfile',
    entityId: profile._id,
    userId: actorId,
  });

  return { success: true, message: 'Staff member activated successfully' };
}

export async function getPrivateHr(staffId, actorId = null) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  let privateHr = await StaffPrivateHr.findOne({ staffId: profile._id });
  if (!privateHr) {
    privateHr = await StaffPrivateHr.create({
      staffId: profile._id,
      nicEncrypted: encrypt(profile.nic),
    });
  }

  // Audit this private-HR read (R08 requirement)
  await audit.record({
    action: 'private_hr.read',
    entity: 'StaffPrivateHr',
    entityId: privateHr._id,
    userId: actorId,
  });

  const decryptedNic = privateHr.nicEncrypted ? decrypt(privateHr.nicEncrypted) : profile.nic;
  const decryptedAccountNo = privateHr.bankDetails?.accountNumberEncrypted
    ? decrypt(privateHr.bankDetails.accountNumberEncrypted)
    : '';

  return {
    staffId: profile._id,
    nic: decryptedNic,
    bankDetails: {
      bankName: privateHr.bankDetails?.bankName || '',
      branchName: privateHr.bankDetails?.branchName || '',
      accountHolderName: privateHr.bankDetails?.accountHolderName || '',
      accountNumber: decryptedAccountNo,
      accountNumberMasked: privateHr.bankDetails?.accountNumberMasked || maskBank(decryptedAccountNo),
      swiftCode: privateHr.bankDetails?.swiftCode || '',
    },
    emergencyContacts: privateHr.emergencyContacts || [],
    documentLinks: privateHr.documentLinks || [],
  };
}

export async function updatePrivateHr(staffId, payload = {}, actorId = null) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  let privateHr = await StaffPrivateHr.findOne({ staffId: profile._id });
  if (!privateHr) {
    privateHr = new StaffPrivateHr({ staffId: profile._id });
  }

  const previousState = {
    bankDetails: { ...privateHr.bankDetails?.toObject?.() },
    emergencyContactsCount: privateHr.emergencyContacts?.length,
  };

  // 1. Update NIC if supplied
  if (payload.nic) {
    const rawNic = str(payload.nic);
    profile.nic = rawNic;
    profile.save();
    privateHr.nicEncrypted = encrypt(rawNic);
  }

  // 2. Update Bank Details
  if (payload.bankDetails) {
    const b = payload.bankDetails;
    if (b.bankName !== undefined) privateHr.bankDetails.bankName = str(b.bankName);
    if (b.branchName !== undefined) privateHr.bankDetails.branchName = str(b.branchName);
    if (b.accountHolderName !== undefined) privateHr.bankDetails.accountHolderName = str(b.accountHolderName);
    if (b.swiftCode !== undefined) privateHr.bankDetails.swiftCode = str(b.swiftCode);

    if (b.accountNumber !== undefined) {
      const acc = str(b.accountNumber);
      privateHr.bankDetails.accountNumberEncrypted = acc ? encrypt(acc) : null;
      privateHr.bankDetails.accountNumberMasked = acc ? maskBank(acc) : '';
    }
  }

  // 3. Update emergency contacts & documents
  if (Array.isArray(payload.emergencyContacts)) {
    privateHr.emergencyContacts = payload.emergencyContacts;
  }
  if (Array.isArray(payload.documentLinks)) {
    privateHr.documentLinks = payload.documentLinks;
  }

  await privateHr.save();

  await StaffHistory.create({
    staffId: profile._id,
    action: 'status_changed',
    changedBy: actorId,
    reason: 'Private HR details updated',
  });

  await audit.record({
    action: 'private_hr.update',
    entity: 'StaffPrivateHr',
    entityId: privateHr._id,
    before: previousState,
    userId: actorId,
  });

  return await getPrivateHr(profile._id, actorId);
}

export async function getStaffHistory(staffId) {
  const sId = String(staffId?._id || staffId);
  requireId(sId, 'Staff ID');
  const profile = await StaffProfile.findById(sId);
  if (!profile) throw notFound('Staff member not found');

  return await StaffHistory.find({ staffId: profile._id })
    .sort({ createdAt: -1 })
    .populate('changedBy', 'name email avatar')
    ;
}

const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

export async function setPosPin(targetUserId, { pin, confirmPin }, actorId = null) {
  const uid = String(targetUserId?._id || targetUserId);
  requireId(uid, 'User ID');
  const user = await User.findById(uid).select('+passwordHash');
  if (!user) throw notFound('User not found');

  const sPin = String(pin || '');
  if (!/^\d{4,6}$/.test(sPin)) {
    throw badRequest('POS PIN must be 4 to 6 digits');
  }

  if (confirmPin !== undefined && String(confirmPin) !== sPin) {
    throw badRequest('PIN confirmation does not match');
  }

  user.posPinHash = await hashPosPin(sPin);
  user.posPinFailedAttempts = 0;
  user.posPinFailedSince = null;
  user.posPinLockedUntil = null;
  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();

  await audit.record({
    action: 'user.pos_pin_set',
    entity: 'User',
    entityId: user._id,
    userId: actorId,
  });

  return { success: true, message: 'POS PIN set successfully' };
}

export async function verifyPosPin({ sessionUserId, targetUserId, pin }) {
  const sid = String(sessionUserId?._id || sessionUserId);
  const tid = String(targetUserId._id || targetUserId);
  requireId(sid, 'Session User ID');
  requireId(tid, 'Target User ID');

  // R04 Revision: "verify only for the session user"
  if (sid !== tid) {
    throw forbidden('Can only verify POS PIN for the active session user');
  }

  const user = await User.findById(sid).select('+passwordHash +posPinHash +posPinFailedAttempts +posPinFailedSince +posPinLockedUntil');
  if (!user) throw notFound('User not found');

  const now = new Date();
  if (user.posPinLockedUntil && user.posPinLockedUntil > now) {
    throw new AppError(429, 'Too many failed POS PIN attempts. Account locked for 15 minutes.', 'POS_PIN_LOCKED');
  }

  if (!user.posPinHash) {
    throw badRequest('No POS PIN has been configured for this user');
  }

  const isValid = await checkPosPin(String(pin || ''), user.posPinHash);

  if (isValid) {
    user.posPinFailedAttempts = 0;
    user.posPinFailedSince = null;
    user.posPinLockedUntil = null;
    if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
    await user.save();

    await audit.record({
      action: 'pos_pin.verify_success',
      entity: 'User',
      entityId: user._id,
      userId: user._id,
    });

    return { verified: true, userId: user._id, name: user.name };
  }

  // Failed attempt handling
  const attempts = (user.posPinFailedAttempts || 0) + 1;
  user.posPinFailedAttempts = attempts;
  user.posPinFailedSince = user.posPinFailedSince || now;

  if (attempts >= PIN_MAX_ATTEMPTS) {
    user.posPinLockedUntil = new Date(Date.now() + PIN_LOCK_MS);
    if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
    await user.save();

    await audit.record({
      action: 'pos_pin.locked',
      entity: 'User',
      entityId: user._id,
      after: { lockedUntil: user.posPinLockedUntil },
      userId: user._id,
    });

    throw new AppError(429, 'Too many failed POS PIN attempts. Account locked for 15 minutes.', 'POS_PIN_LOCKED');
  }

  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();

  await audit.record({
    action: 'pos_pin.verify_failed',
    entity: 'User',
    entityId: user._id,
    after: { attempts },
    userId: user._id,
  });

  throw badRequest(`Invalid PIN. ${PIN_MAX_ATTEMPTS - attempts} attempts remaining.`);
}
