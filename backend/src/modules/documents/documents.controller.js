import * as docService from './documents.service.js';
import { getContext } from '../../core/tenantContext.js';

function getTenantId(req) {
  return req.auth?.tenantId || getContext().tenantId;
}

export const createTemplate = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.createTemplate({
    tenantId,
    name: req.body.name,
    category: req.body.category,
    bodyHtml: req.body.bodyHtml,
    createdBy: req.auth.userId,
  });
  res.status(201).json({ success: true, message: 'Document template created successfully', data });
};

export const listTemplates = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.listTemplates({
    tenantId,
    category: req.query.category,
    isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' : null,
  });
  res.json({ success: true, data });
};

export const getTemplate = async (req, res) => {
  var tenantId = getTenantId(req);
  const data = await docService.getTemplateById({
    tenantId,
    templateId: req.params.id,
  });
  res.json({ success: true, data });
};

export const updateTemplate = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.updateTemplate({
    tenantId,
    templateId: req.params.id,
    updates: req.body,
    updatedBy: req.auth.userId,
  });
  res.json({ success: true, message: 'Document template updated successfully', data });
};

export const issueDocument = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.issueDocument({
    tenantId,
    templateId: req.body.templateId,
    staffId: req.body.staffId,
    actorUser: req.auth,
    customTitle: req.body.customTitle,
  });
  res.status(201).json({ success: true, message: 'Document issued successfully', data });
};

export const listIssued = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.listIssuedDocuments({
    tenantId,
    staffId: req.query.staffId,
    userId: req.query.userId,
  });
  res.json({ success: true, data });
};

export const getIssued = async (req, res) => {
  const tenantId = getTenantId(req);
  const data = await docService.getIssuedDocumentById({
    tenantId,
    documentId: req.params.id,
    actorUser: req.auth,
  });
  res.json({ success: true, data });
};
