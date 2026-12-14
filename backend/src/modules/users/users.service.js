import User from './User.model.js';
import Role from '../roles/Role.model.js';
import Branch from '../branches/Branch.model.js';
import { getContext, runAsPlatform } from '../../core/tenantContext.js';
import { hashPassword, newToken, verifyPassword } from '../../core/password.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../core/errors.js';
import { SPECIALS, MODULES, ACTIONS } from '../../core/permissions.js';
import { str, isId, requireId } from '../../core/validate.js';
import { config } from '../../core/config.js';
import audit from '../../core/audit.js';
import { setPasswordLink, issueToken } from '../auth/auth.service.js';
import { revokeUserSessions } from '../auth/session.service.js';
import { assertCanAddUser, tenantFromContext } from '../plans/planLimits.js';

const isOwnerCtx = () => getContext().role.key === 'owner';

async function checkRole(roleId) {
  const strId = String(roleId?._id || roleId);
  requireId(strId, 'role id');
  const role = await Role.findById(strId);
  console.log('DEBUG', role);
  if (!role) throw badRequest('Role not found');
  if (role.key === 'owner' && !isOwnerCtx()) throw forbidden('Only an owner can assign the Owner role');
  return role;
}

async function checkBranches(ids) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Select at least one branch');
  const strIds = ids.map((id) => String(id?._id || id));
  if (!strIds.every(isId)) throw badRequest('Select at least one branch');
  const unique = [...new Set(strIds)];
  if ((await Branch.countDocuments({ _id: { $in: unique }, isActive: true })) !== unique.length) throw badRequest('Unknown branch');
  return unique;
}

function parseLimit(v) {
  if (v === null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw badRequest('Discount limit must be between 0 and 100');
  return n;
}

async function pinHash(pin) {
  if (!/^\d{4,6}$/.test(String(pin))) throw badRequest('Approval PIN must be 4 to 6 digits');
  return hashPassword(String(pin));
}

/** A tenant must always keep at least one active owner. Throws if `userId` is the last one. */
async function assertNotLastOwner(userId) {
  const ownerRole = await Role.findOne({ key: 'owner' });
  const others = await User.countDocuments({ roleId: ownerRole._id, isActive: true, _id: { $ne: userId } });
  if (others === 0) throw conflict('A shop must always have at least one active owner', 'LAST_OWNER');
}

async function load(id) {
  const strId = String(id?._id || id);
  requireId(strId, 'user id');
  const user = await User.findById(strId).populate('roleId', 'name key');
  if (!user) throw notFound('User not found');
  return user;
}

const isOwnerUser = (u) => u.roleId?.key === 'owner';

export async function inviteUser(b = {}) {
  const email = str(b.email)?.toLowerCase();
  const name = str(b.name);
  if (!name || !email) throw badRequest('Name and email are required');
  const role = await checkRole(b.roleId);
  await assertCanAddUser(await tenantFromContext(), role.key); // plan user/role limits (FRS F-04)
  const branchIds = await checkBranches(b.branchIds);
  var data = { name, email, phone: str(b.phone) || '', roleId: role._id, branchIds };
  if (b.discountLimit !== undefined) data.discountLimit = parseLimit(b.discountLimit);
  if (b.approvalPin !== undefined) data.approvalPinHash = await pinHash(b.approvalPin);
  if (b.grants !== undefined && typeof b.grants === 'object') data.grants = b.grants;
  // random unusable password until the invitation is accepted
  data.passwordHash = await hashPassword(newToken().token);
  const user = await User.create(data);
  const token = await issueToken(user._id, 'invite', 48 * 60);
  await audit.record({ action: 'user.create', entity: 'User', entityId: user._id, after: user });
  // TODO(Dev 5): email/SMS the invitation via the notification service. Development only: log the link.
  if (config.env !== 'production') console.log(`[dev] invitation link for ${email}: ${setPasswordLink('set-password', token)}`);
  return { user, token };
}

export async function updateUser(id, b = {}) {
  const user = await load(id);
  if (isOwnerUser(user) && !isOwnerCtx()) throw forbidden('Only an owner can change an owner');
  const before = user.toObject();
  if (str(b.name)) user.name = str(b.name);
  if (str(b.phone) !== undefined) user.phone = str(b.phone);
  if (b.roleId !== undefined && String(b.roleId) !== String(user.roleId._id)) {
    const role = await checkRole(b.roleId);
    if (isOwnerUser(user) && role.key !== 'owner' && user.isActive) await assertNotLastOwner(user._id);
    user.roleId = role._id;
  }
  if (b.branchIds !== undefined) user.branchIds = await checkBranches(b.branchIds);
  if (b.discountLimit !== undefined) user.discountLimit = parseLimit(b.discountLimit);
  if (b.approvalPin !== undefined) user.approvalPinHash = await pinHash(b.approvalPin);
  if (b.grants !== undefined && typeof b.grants === 'object') {
    user.grants = b.grants;
    user.markModified('grants');
  }
  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();
  await audit.record({ action: 'user.update', entity: 'User', entityId: user._id, before, after: user });
  return user;
}

export async function getEffectivePermissions(id) {
  const user = await load(id);
  const roleId = user.roleId?._id || user.roleId;
  const role = await Role.findById(roleId).lean();
  if (!role) throw notFound('Role not found');

  const roleGrid = role.grid || {};
  const overrides = user.grants || {};
  const effective = {};

  for (const mod of MODULES) {
    effective[mod] = {};
    for (const act of ACTIONS) {
      if (overrides[mod]?.[act] !== undefined) {
        effective[mod][act] = Boolean(overrides[mod][act]);
      } else {
        effective[mod][act] = Boolean(roleGrid[mod]?.[act]);
      }
    }
  }

  return {
    userId: user._id,
    userName: user.name,
    roleId: role._id,
    roleKey: role.key,
    roleName: role.name,
    roleDefaults: roleGrid,
    overrides,
    effective,
  };
}

export async function updateGrants(id, { grants = {}, reason = '' } = {}, auth = {}) {
  const user = await load(id);
  const before = user.grants ? JSON.parse(JSON.stringify(user.grants)) : {};

  // If target is the last active owner, block stripping their owner grants
  if (isOwnerUser(user) && user.isActive) {
    const ownerRole = await Role.findOne({ key: 'owner' });
    const otherOwners = await User.countDocuments({ roleId: ownerRole._id, isActive: true, _id: { $ne: user._id } });
    if (otherOwners === 0) {
      if (grants && Object.values(grants).some((mod) => typeof mod === 'object' && Object.values(mod).some((val) => val == false))) {
        throw conflict('Cannot restrict permissions on the last active owner', 'LAST_OWNER');
      }
    }
  }

  if (user.roleId && user.roleId._id) {
    user.roleId = user.roleId._id;
  }
  user.grants = grants;
  user.markModified('grants');
  await user.save();

  await audit.record({
    action: 'user.grants_updated',
    entity: 'User',
    entityId: user._id,
    before,
    after: grants,
    reason: str(reason) || 'Grant overrides updated',
    changedBy: auth.userId || null,
  });

  return await getEffectivePermissions(String(user._id));
}

export async function setActive(id, active) {
  const user = await load(id);
  if (isOwnerUser(user) && !isOwnerCtx()) throw forbidden('Only an owner can change an owner');
  if (!active && isOwnerUser(user) && user.isActive) await assertNotLastOwner(user._id);
  user.isActive = active;
  if (user.roleId && user.roleId._id) user.roleId = user.roleId._id;
  await user.save();
  if (!active) await revokeUserSessions(user._id, null, 'deactivated');
  await audit.record({ action: active ? 'user.activate' : 'user.deactivate', entity: 'User', entityId: user._id });
  return user;
}

export const getUser = load;

const PIN_MAX_FAILURES = 5;
const PIN_WINDOW_MS = 15 * 60 * 1000; // failure window and lock length
const pinLocked = () => new AppError(429, 'Too many wrong approval PINs. Try again in 15 minutes.', 'PIN_LOCKED');

export async function verifyApprovalPin({ tenantId, requestedBy, pin, special = 'approve_discount' }) {
  if (!SPECIALS.includes(special)) throw badRequest('Unknown approval permission');
  const { ip, device } = getContext() || {};
  return runAsPlatform(async () => {
    const now = new Date();
    const notLocked = { $or: [{ pinLockedUntil: null }, { pinLockedUntil: { $lt: now } }] };
    if (!pin) {
      if (await User.exists({ _id: requestedBy, tenantId, pinLockedUntil: { $gt: now } })) throw pinLocked();
      return null;
    }

    const inWindow = { $gte: [{ $ifNull: ['$pinFailedSince', new Date(0)] }, new Date(now - PIN_WINDOW_MS)] };
    const reserved = await User.findOneAndUpdate(
      { _id: requestedBy, tenantId, ...notLocked },
      [
        {
          $set: {
            pinFailedAttempts: { $cond: [inWindow, { $add: [{ $ifNull: ['$pinFailedAttempts', 0] }, 1] }, 1] },
            pinFailedSince: { $cond: [inWindow, '$pinFailedSince', now] },
          },
        },
        { $set: { pinLockedUntil: { $cond: [{ $gte: ['$pinFailedAttempts', PIN_MAX_FAILURES] }, new Date(+now + PIN_WINDOW_MS), null] } } },
      ],
      { new: true, projection: { pinFailedAttempts: 1, pinLockedUntil: 1 } }
    ).lean();
    if (!reserved) throw pinLocked();

    const roles = await Role.find({ tenantId, $or: [{ key: 'owner' }, { [`special.${special}`]: true }] }).select('_id').lean();
    const approvers = await User.find({
      tenantId,
      isActive: true,
      approvalPinHash: { $ne: null },
      roleId: { $in: roles.map((r) => r._id) },
    }).select('+approvalPinHash');
    for (const u of approvers) {
      if (await verifyPassword(String(pin), u.approvalPinHash)) {
        await User.updateOne({ _id: requestedBy, tenantId }, { pinFailedAttempts: 0, pinFailedSince: null, pinLockedUntil: null });
        return { approverId: u._id };
      }
    }

    const attempts = reserved.pinFailedAttempts;
    const auditBase = { entity: 'User', entityId: requestedBy, tenantId, userId: requestedBy, ip, device };
    await audit.record({ ...auditBase, action: 'pin.verify_failed', after: { special, failuresInWindow: attempts } });
    if (reserved.pinLockedUntil) await audit.record({ ...auditBase, action: 'pin.locked', after: { lockedUntil: reserved.pinLockedUntil } });
    return null;
  });
}
