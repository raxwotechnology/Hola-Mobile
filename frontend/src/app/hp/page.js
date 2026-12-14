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
import { listHpAgreements, getHpStatement, collectHpInstallment } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function HpAgreementsPage() {
  const [agreements, setAgreements] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [selectedStatement, setSelectedStatement] = useState(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [paymentRef, setPaymentRef] = useState('');

  const fetchAgreements = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await listHpAgreements();
      setAgreements(res.items || []);
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to load HP agreements.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    listHpAgreements()
      .then((res) => {
        if (!ignore) {
          setAgreements(res.items || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load HP agreements.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  const viewStatement = async (id) => {
    try {
      const res = await getHpStatement(id);
      setSelectedStatement(res.data);
      if (res.data.agreement?.installmentAmountCents) {
        setCollectAmount((res.data.agreement.installmentAmountCents / 100).toString());
      }
    } catch (err) {
      setError(err.message || 'Failed to load agreement statement');
    }
  };

  const handleCollect = async () => {
    if (!selectedStatement || !collectAmount) return;
    try {
      const cents = Math.round(Number(collectAmount) * 100);
      await collectHpInstallment(selectedStatement.agreement._id, cents, paymentRef || 'CASH');
      setSuccess(`Collected installment payment of Rs ${Number(collectAmount).toLocaleString()}`);
      viewStatement(selectedStatement.agreement._id);
      fetchAgreements();
    } catch (err) {
      setError(err.message || 'Failed to record installment collection');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view HP / credit agreements." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Hire Purchase & Installment Registry"
        subtitle="Manage customer credit contracts, automated payment schedules, and overdue debt aging"
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading HP agreements...</p>
          </div>
        ) : agreements.length === 0 ? (
          <Card>
            <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
              <h4>No HP agreements found</h4>
              <p>Hire purchase agreements created at checkout will appear here.</p>
            </div>
          </Card>
        ) : (
          <Card>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                  <th style={{ padding: '12px 16px' }}>Agreement #</th>
                  <th style={{ padding: '12px 16px' }}>Customer</th>
                  <th style={{ padding: '12px 16px' }}>Financed Total</th>
                  <th style={{ padding: '12px 16px' }}>Paid</th>
                  <th style={{ padding: '12px 16px' }}>Balance Due</th>
                  <th style={{ padding: '12px 16px' }}>Inst. Count</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {agreements.map((a) => (
                  <tr key={a._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{a.agreementNumber}</td>
                    <td style={{ padding: '12px 16px' }}>{a.customerSnapshot?.name} ({a.customerSnapshot?.phone})</td>
                    <td style={{ padding: '12px 16px' }}>Rs {(a.totalPayableCents / 100).toLocaleString()}</td>
                    <td style={{ padding: '12px 16px', color: '#027a48' }}>Rs {(a.paidAmountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: a.balanceDueCents > 0 ? '#b42318' : '#027a48' }}>
                      Rs {(a.balanceDueCents / 100).toLocaleString()}
                    </td>
                    <td style={{ padding: '12px 16px' }}>{a.installmentCount} mos</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          padding: '4px 8px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: a.status === 'completed' ? '#ecfdf3' : '#eff8ff',
                          color: a.status === 'completed' ? '#027a48' : '#175cd3',
                        }}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <button
                        onClick={viewStatement(a._id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#445EE4',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Statement →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Statement & Collection Modal */}
      {selectedStatement && (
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
          <div style={{ background: '#fff', borderRadius: 16, width: 680, maxWidth: '90%', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Customer Statement: {selectedStatement.agreement?.agreementNumber}</h3>
              <button onClick={() => setSelectedStatement(null)} style={{ border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer' }}>
                ✕
              </button>
            </div>

            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, background: '#f9fafb', padding: 12, borderRadius: 8, fontSize: 13 }}>
              <div><strong>Customer:</strong> {selectedStatement.agreement?.customerSnapshot?.name}</div>
              <div><strong>NIC:</strong> {selectedStatement.agreement?.customerSnapshot?.nic || 'N/A'}</div>
              <div><strong>Phone:</strong> {selectedStatement.agreement?.customerSnapshot?.phone}</div>
              <div><strong>Total Financed:</strong> Rs {(selectedStatement.summary.totalPayableCents / 100).toLocaleString()}</div>
              <div><strong>Total Paid:</strong> Rs {(selectedStatement.summary?.paidAmountCents / 100).toLocaleString()}</div>
              <div style={{ color: '#b42318' }}><strong>Balance Due:</strong> Rs {(selectedStatement.summary?.balanceDueCents / 100).toLocaleString()}</div>
            </div>

            <h4 style={{ marginTop: 20 }}>Scheduled Installments</h4>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #eaecf0' }}>
                  <th style={{ padding: 8, textAlign: 'center' }}>#</th>
                  <th style={{ padding: 8, textAlign: 'left' }}>Due Date</th>
                  <th style={{ padding: 8, textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: 8, textAlign: 'right' }}>Paid</th>
                  <th style={{ padding: 8, textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {selectedStatement.agreement?.schedule?.map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: 8, textAlign: 'center' }}>{row.installmentNo}</td>
                    <td style={{ padding: 8 }}>{new Date(row.dueDate).toLocaleDateString()}</td>
                    <td style={{ padding: 8, textAlign: 'right' }}>Rs {(row.amountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'right', color: '#027a48' }}>Rs {(row.paidAmountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'center' }}>
                      <span
                        style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          fontSize: 11,
                          fontWeight: 600,
                          background: row.status === 'paid' ? '#ecfdf3' : row.status === 'overdue' ? '#fef3f2' : '#fff9eb',
                          color: row.status === 'paid' ? '#027a48' : row.status === 'overdue' ? '#b42318' : '#b54708',
                        }}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selectedStatement.agreement?.status !== 'completed' && (
              <div style={{ marginTop: 24, background: '#f8f9fc', padding: 16, borderRadius: 12 }}>
                <h4>Collect Installment</h4>
                <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                  <input
                    type="number"
                    placeholder="Amount (Rs)"
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                  />
                  <input
                    type="text"
                    placeholder="Receipt Ref (optional)"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                  />
                  <Button variant="primary" onClick={handleCollect}>
                    Record Payment
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
