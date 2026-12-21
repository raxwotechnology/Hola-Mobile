'use client';

import { useState, useEffect } from 'react';
import {
  AppHeader,
  Button,
  Alert,
  Card,
  Spinner,
} from '../../components/ui';
import AccessDenied from '../../components/AccessDenied';
import { listVouchers, createVoucher, listPromotions, createPromotion, listReceiptTemplates, saveReceiptTemplate } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function PromotionsPage() {
  const [tab, setTab] = useState('vouchers');
  const [vouchers, setVouchers] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  // Modal forms
  const [isVoucherModalOpen, setIsVoucherModalOpen] = useState(false);
  const [voucherForm, setVoucherForm] = useState({
    code: '',
    title: '',
    discountType: 'fixed_amount',
    discountValue: 1000,
    minSpendCents: 500000,
    maxUsageCount: 10,
  });

  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [templateForm, setTemplateForm] = useState({
    templateName: 'Storefront Thermal 80mm',
    paperSize: 'thermal_80',
    controls: {
      headerTitle: 'CELLIVO MOBIXA STORE',
      showLogo: true,
      showTaxBreakdown: true,
      showImei: true,
      showWarrantyPolicy: true,
      warrantyPolicyText: '1 Year official warranty. Keep invoice for claims.',
      showQrVerification: true,
    },
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      if (tab === 'vouchers') {
        const res = await listVouchers();
        setVouchers(res.items || []);
      } else if (tab === 'rules') {
        const res = await listPromotions();
        setPromotions(res.data || []);
      } else {
        const res = await listReceiptTemplates();
        setTemplates(res.data || []);
      }
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to load records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        if (tab === 'vouchers') {
          const res = listVouchers();
          if (!ignore) setVouchers(res.items || []);
        } else if (tab === 'rules') {
          const res = await listPromotions();
          if (!ignore) setPromotions(res.data || []);
        } else {
          const res = await listReceiptTemplates();
          if (!ignore) setTemplates(res.data || []);
        }
      } catch (err) {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load records.');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, []);

  const handleCreateVoucher = async () => {
    try {
      await createVoucher({
        ...voucherForm,
        discountValue: voucherForm.discountType == 'fixed_amount' ? voucherForm.discountValue * 100 : voucherForm.discountValue,
      });
      setSuccess('Voucher created successfully');
      setIsVoucherModalOpen(false);
      fetchData();
    } catch (err) {
      setError(err.message || 'Failed to create voucher');
    }
  };

  const handleSaveTemplate = async () => {
    try {
      await saveReceiptTemplate(templateForm);
      setSuccess('Receipt template saved with updated version');
      setIsTemplateModalOpen(false);
      fetchData();
    } catch (err) {
      setError(err.message || 'Failed to save receipt template');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view promotions or receipt settings." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Promotions, Vouchers & Receipts"
        subtitle="Configure BOGO rules, atomic voucher reservations, and versioned thermal/A4 receipt templates"
        actions={
          <div style={{ display: 'flex', gap: 10 }}>
            {tab === 'vouchers' && (
              <Button variant="primary" onClick={() => setIsVoucherModalOpen(true)}>
                + New Voucher
              </Button>
            )}
            {tab === 'templates' && (
              <Button variant="primary" onClick={() => setIsTemplateModalOpen(true)}>
                + Save Template Version
              </Button>
            )}
          </div>
        }
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      {/* Tabs */}
      <div style={{ marginTop: 20, display: 'flex', gap: 12 }}>
        <button
          onClick={() => setTab('vouchers')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'vouchers' ? '#445EE4' : '#eaecf0',
            color: tab === 'vouchers' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Vouchers & Codes
        </button>
        <button
          onClick={() => setTab('rules')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'rules' ? '#445EE4' : '#eaecf0',
            color: tab === 'rules' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          BOGO & Discount Rules
        </button>
        <button
          onClick={() => setTab('templates')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'templates' ? '#445EE4' : '#eaecf0',
            color: tab === 'templates' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Mobixa Receipt Designer
        </button>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading promotions...</p>
          </div>
        ) : tab === 'vouchers' ? (
          vouchers.length === 0 ? (
            <Card>
              <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
                <h4>No active vouchers</h4>
                <p>Create promotional vouchers with atomic concurrency safeguards.</p>
              </div>
            </Card>
          ) : (
            <Card>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                    <th style={{ padding: '12px 16px' }}>Code</th>
                    <th style={{ padding: '12px 16px' }}>Title</th>
                    <th style={{ padding: '12px 16px' }}>Discount</th>
                    <th style={{ padding: '12px 16px' }}>Usage Limit</th>
                    <th style={{ padding: '12px 16px' }}>Used</th>
                    <th style={{ padding: '12px 16px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {vouchers.map((v) => (
                    <tr key={v._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#445EE4' }}>{v.code}</td>
                      <td style={{ padding: '12px 16px' }}>{v.title}</td>
                      <td style={{ padding: '12px 16px' }}>
                        {v.discountType === 'percentage' ? `${v.discountValue}%` : `Rs ${(v.discountValue / 100).toLocaleString()}`}
                      </td>
                      <td style={{ padding: '12px 16px' }}>{v.maxUsageCount} redemptions</td>
                      <td style={{ padding: '12px 16px' }}>{v.usedCount} used ({v.reservedCount} reserved)</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{ padding: '4px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600, background: '#ecfdf3', color: '#027a48' }}>
                          Active
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
        ) : tab === 'rules' ? (
          <Card>
            <h4>BOGO & Promotional Rules</h4>
            <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#f8f9fc', fontSize: 13 }}>
              <strong>Verified Active Rule: Buy 1 Get 1 Free (Cheapest Item Free)</strong>
              <p style={{ marginTop: 4, color: '#475467' }}>
                Sorted descending by unit price. In pairs of 2, the lower priced item receives 100% discount, prorated across the pair to guarantee refund protection.
              </p>
            </div>
          </Card>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
            {templates.map((tpl) => (
              <Card key={tpl._id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 15 }}>{tpl.templateName}</strong>
                  <span style={{ fontSize: 12, background: '#eff8ff', color: '#175cd3', padding: '2px 8px', borderRadius: 4 }}>
                    v{tpl.version}
                  </span>
                </div>
                <div style={{ marginTop: 12, fontSize: 13, color: '#475467', lineHeight: 1.6 }}>
                  <div>Paper Size: <strong>{tpl.paperSize}</strong></div>
                  <div>Header: {tpl.controls?.headerTitle}</div>
                  <div>Tax Breakdown: {tpl.controls?.showTaxBreakdown ? 'Enabled' : 'Disabled'}</div>
                  <div>QR Code: {tpl.controls?.showQrVerification ? 'Enabled' : 'Disabled'}</div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* New Voucher Modal */}
      {isVoucherModalOpen && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div style={{ background: '#fff', borderRadius: 16, width: 450, padding: 24 }}>
            <h3>Create Promotional Voucher</h3>
            <div style={{ marginTop: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Voucher Code:</label>
              <input
                type="text"
                placeholder="e.g. SUMMER100"
                value={voucherForm.code}
                onChange={(e) => setVoucherForm({ ...voucherForm, code: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Title:</label>
              <input
                type="text"
                placeholder="Summer Discount Voucher"
                value={voucherForm.title}
                onChange={(e) => setVoucherForm({ ...voucherForm, title: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Fixed Amount (Rs):</label>
              <input
                type="number"
                value={voucherForm.discountValue}
                onChange={(e) => setVoucherForm({ ...voucherForm, discountValue: Number(e.target.value) })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Usage Limit (Total uses):</label>
              <input
                type="number"
                value={voucherForm.maxUsageCount}
                onChange={(e) => setVoucherForm({ ...voucherForm, maxUsageCount: Number(e.target.value) })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>

            <div style={{ marginTop: 20, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setIsVoucherModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleCreateVoucher} disabled={!voucherForm.code}>
                Save Voucher
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
