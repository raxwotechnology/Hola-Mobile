import express from 'express';
import { protect } from '../../core/auth.js';
import { subscriptionGuard } from '../plans/planLimits.js';
import { requirePermission } from '../../core/permissions.js';
import { wrap } from '../../core/errors.js';
import * as service from './promotions.service.js';

const router = express.Router();

router.use(protect, subscriptionGuard);

// Vouchers
router.get('/vouchers', requirePermission('pos.view'), wrap(async (req, res) => {
  const result = await service.listVouchers({ tenantId: req.auth.tenantId, ...req.query });
  res.json({ success: true, ...result });
}));

router.post('/vouchers', requirePermission('pos.create'), wrap(async (req, res) => {
  const voucher = await service.createVoucher({ tenantId: req.auth.tenantId, payload: req.body });
  res.status(201).json({ success: true, message: 'Voucher created', data: voucher });
}));

router.post('/vouchers/reserve', requirePermission('pos.create'), wrap(async (req, res) => {
  const { code, orderAmountCents } = req.body;
  const result = await service.reserveVoucher({
    tenantId: req.auth.tenantId,
    code,
    orderAmountCents,
  });
  res.json({ success: true, message: 'Voucher reserved successfully', data: result });
}));

router.post('/vouchers/release', requirePermission('pos.create'), wrap(async (req, res) => {
  const { code } = req.body;
  await service.releaseVoucherReservation({ tenantId: req.auth.tenantId, code });
  res.json({ success: true, message: 'Voucher reservation released' });
}));

// Promotions
router.get('/rules', requirePermission('pos.view'), wrap(async (req, res) => {
  const rules = await service.listPromotions({ tenantId: req.auth.tenantId, ...req.query });
  res.json({ success: true, data: rules });
}));

router.post('/rules', requirePermission('pos.create'), wrap(async (req, res) => {
  const promo = service.createPromotion({ tenantId: req.auth.tenantId, payload: req.body });
  res.status(201).json({ success: true, message: 'Promotion rule created', data: promo });
}));

// Receipt Templates
router.get('/templates', requirePermission('settings.view'), wrap(async (req, res) => {
  const templates = await service.listReceiptTemplates({ tenantId: req.auth.tenantId });
  res.json({ success: true, data: templates });
}));

router.post('/templates', requirePermission('settings.edit'), wrap(async (req, res) => {
  const template = await service.saveReceiptTemplate({ tenantId: req.auth.tenantId, payload: req.body });
  res.status(201).json({ success: true, message: 'Receipt template saved', data: template });
}));

export default router;
