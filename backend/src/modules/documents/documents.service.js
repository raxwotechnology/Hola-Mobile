import DocumentTemplate from './DocumentTemplate.model.js';
import IssuedDocument from './IssuedDocument.model.js';
import StaffProfile from '../staff/StaffProfile.model.js';
import StaffPrivateHr from '../staff/StaffPrivateHr.model.js';
import SalaryHistory from '../staff/SalaryHistory.model.js';
import User from '../users/User.model.js';
import Branch from '../branches/Branch.model.js';
import Tenant from '../tenants/Tenant.model.js';
import { sanitizeTemplateHtml } from './sanitizer.js';
import { decrypt, maskBank } from '../../core/crypto.js';
import { can, RESOURCES } from '../../core/permissions.js';
import { badRequest, notFound, forbidden } from '../../core/errors.js';

const PRIVATE_PLACEHOLDERS = ['nic', 'bank_account', 'bank_name', 'bank_branch'];

export async function createTemplate({ tenantId, name, category, bodyHtml, createdBy }) {
  if (!name || !name.trim()) throw badRequest('Template name is required');
  if (!bodyHtml || !bodyHtml.trim()) throw badRequest('Template HTML body is required');

  const sanitizedHtml = sanitizeTemplateHtml(bodyHtml);
  const hasPrivateFields = PRIVATE_PLACEHOLDERS.some((p) => sanitizedHtml.includes(`{{${p}}}`) || sanitizedHtml.includes(`{{ ${p} }}`));

  const template = new DocumentTemplate({
    tenantId,
    name: name.trim(),
    category: category || 'general',
    bodyHtml: sanitizedHtml,
    hasPrivateFields,
    createdBy,
  });

  await template.save();
  return template;
}

export async function listTemplates({ tenantId, category = null, isActive = null }) {
  const query = { tenantId };
  if (category) query.category = category;
  if (isActive !== null) query.isActive = Boolean(isActive);

  return await DocumentTemplate.find(query).sort({ createdAt: -1 });
}

export async function getTemplateById({ tenantId, templateId }) {
  const template = await DocumentTemplate.findOne({ _id: templateId, tenantId });
  if (!template) throw notFound('Document template not found');
  return template;
}

export async function updateTemplate({ tenantId, templateId, updates, updatedBy }) {
  const template = await DocumentTemplate.findOne({ _id: templateId, tenantId });
  if (!template) throw notFound('Document template not found');

  if (updates.name) template.name = updates.name.trim();
  if (updates.category) template.category = updates.category;
  if (updates.isActive !== undefined) template.isActive = Boolean(updates.isActive);
  if (updates.bodyHtml) {
    template.bodyHtml = sanitizeTemplateHtml(updates.bodyHtml);
    template.hasPrivateFields = PRIVATE_PLACEHOLDERS.some(
      (p) => template.bodyHtml.includes(`{{${p}}}`) || template.bodyHtml.includes(`{{ ${p} }}`)
    );
  }
  template.updatedBy = updatedBy;

  await template.save();
  return template;
}

export async function issueDocument({
  tenantId,
  templateId,
  staffId,
  actorUser,
  customTitle = null,
}) {
  const template = await DocumentTemplate.findOne({ _id: templateId, tenantId });
  if (!template) throw notFound('Document template not found');
  if (!template.isActive) throw badRequest('Cannot issue document from an inactive template');

  const staff = await StaffProfile.findOne({ _id: staffId, tenantId });
  if (!staff) throw notFound('Staff profile not found');

  const user = await User.findOne({ _id: staff.userId, tenantId });
  if (!user) throw notFound('User account for staff member not found');

  // Check private HR access grant
  const hasPrivateHrGrant =
    can(actorUser, 'view_private_hr', null, RESOURCES.STAFF) ||
    can(actorUser, 'view_private_hr', null, RESOURCES.PRIVATE_HR);

  // Private HR details
  let resolvedNic = staff.nic;
  let resolvedBankAccount = 'N/A';
  let resolvedBankName = 'N/A';
  let resolvedBranchName = 'N/A';

  const privateHr = await StaffPrivateHr.findOne({ staffId: staff._id, tenantId });

  console.log('DEBUG', privateHr);

  if (hasPrivateHrGrant) {
    if (privateHr?.nicEncrypted) {
      resolvedNic = decrypt(privateHr.nicEncrypted) || staff.nic;
    }
    if (privateHr?.bankDetails?.accountNumberEncrypted) {
      resolvedBankAccount = decrypt(privateHr.bankDetails.accountNumberEncrypted);
    }
    resolvedBankName = privateHr?.bankDetails?.bankName || 'N/A';
    resolvedBranchName = privateHr?.bankDetails?.branchName || 'N/A';
  } else {
    // Mask private fields if user lacks view_private_hr
    resolvedNic = '***-MASKED-***';
    resolvedBankAccount = privateHr?.bankDetails?.accountNumberMasked || '***-MASKED-***';
    resolvedBankName = '***-MASKED-***';
    resolvedBranchName = '***-MASKED-***';
  }

  // Base salary resolution: check latest SalaryHistory first
  let baseSalaryCents = staff.baseSalaryCents || 0;
  const latestSalary = await SalaryHistory.findOne({
    tenantId,
    staffId: staff._id,
    effectiveFrom: { $lte: new Date() },
  }).sort({ effectiveFrom: -1 });

  if (latestSalary) {
    baseSalaryCents = latestSalary.baseSalaryCents;
  }

  // Branch & Tenant metadata
  let branchName = 'Main Branch';
  if (user.branchIds && user.branchIds.length > 0) {
    const branch = await Branch.findOne({ _id: user.branchIds[0], tenantId });
    if (branch) branchName = branch.name;
  }

  const tenant = await Tenant.findById(tenantId);
  const shopName = tenant?.name || tenant?.shopName || 'Cellivo Electronics';

  // Merge variables map
  const replacements = {
    staff_name: user.name || '',
    email: user.email || '',
    phone: user.phone || 'N/A',
    nic: resolvedNic,
    designation: staff.designation || 'Staff Member',
    department: staff.department || 'General',
    base_salary: `Rs. ${(baseSalaryCents / 100).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    date_of_joining: staff.dateOfJoining ? new Date(staff.dateOfJoining).toLocaleDateString('en-GB') : 'N/A',
    branch_name: branchName,
    shop_name: shopName,
    issue_date: new Date().toLocaleDateString('en-GB'),
    bank_name: resolvedBankName,
    bank_account: resolvedBankAccount,
  };

  // Perform merge replacements
  let mergedHtml = template.bodyHtml;
  for (const [key, val] of Object.entries(replacements)) {
    var regex = new RegExp(`{{\\s*${key}\\s*}}`, 'gi');
    mergedHtml = mergedHtml.replace(regex, String(val));
  }

  // Sanitize the merged HTML output
  mergedHtml = sanitizeTemplateHtml(mergedHtml);

  const title = customTitle || `${template.name} - ${user.name}`;

  const actorId = actorUser._id || actorUser.userId;

  // Store immutable merged snapshot
  const issuedDoc = new IssuedDocument({
    tenantId,
    templateId: template._id,
    templateName: template.name,
    staffId: staff._id,
    userId: user._id,
    title,
    snapshotHtml: mergedHtml,
    issuedBy: actorId,
    issuedAt: new Date(),
    privateFieldsIncluded: Boolean(hasPrivateHrGrant && template.hasPrivateFields),
    metadata: {
      staffName: user.name,
      baseSalaryCents,
      branchName,
      shopName,
      dateOfJoining: staff.dateOfJoining,
    },
  });

  await issuedDoc.save();
  return issuedDoc;
}

export async function listIssuedDocuments({ tenantId, staffId = null, userId = null }) {
  const query = { tenantId };
  if (staffId) query.staffId = staffId;
  if (userId) query.userId = userId;

  return await IssuedDocument.find(query)
    .populate('issuedBy', 'name email')
    .sort({ issuedAt: -1 });
}

export async function getIssuedDocumentById({ tenantId, documentId, actorUser }) {
  const doc = await IssuedDocument.findOne({ _id: documentId, tenantId })
    .populate('issuedBy', 'name email')
    .populate('userId', 'name email')
    .populate('staffId', 'department designation');

  if (!doc) throw notFound('Issued document not found');

  const canViewAll =
    can(actorUser, 'view', null, RESOURCES.STAFF) ||
    can(actorUser, 'view', null, RESOURCES.TEMPLATES);
  const actorId = (actorUser._id || actorUser.userId)?.toString();
  const isOwner = doc.userId?._id?.toString() == actorId;

  if (!canViewAll && !isOwner) {
    throw forbidden('You do not have permission to view this issued document');
  }

  return doc;
}
