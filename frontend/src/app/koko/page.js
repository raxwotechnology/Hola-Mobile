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
import { listKokoSettlements, reconcileKokoDeposit, undoKokoReconciliation } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function KokoPage() {
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [reconcileModal, setReconcileModal] = useState(null);
  const [bankRef, setBankRef] = useState('');

  const fetchSettlements = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await listKokoSettlements({ status: filterStatus || undefined });
      setSettlements(res.items || []);
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to load Koko settlements.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    listKokoSettlements({ status: filterStatus || undefined })
      .then((res) => {
        if (!ignore) {
          setSettlements(res.items || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load Koko settlements.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleReconcile = async () => {
    if (!reconcileModal || !bankRef) return;
    try {
      await reconcileKokoDeposit(reconcileModal._id, bankRef);
      setSuccess('Deposit reconciled and posted to ledger');
      setReconcileModal(null);
      setBankRef('');
      fetchSettlements();
    } catch (err) {
      setError(err.message || 'Failed to reconcile deposit');
    }
  };

  const handleUndo = async (id) => {
    try {
      await undoKokoReconciliation(id, 'Rollback requested by accountant');
      setSuccess('Settlement reconciliation undone');
      fetchSettlements();
    } catch (err) {
      setError(err.message || 'Failed to undo reconciliation');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to access finance and Koko settlements." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Koko BNPL Settlement Dashboard"
        subtitle="Match Koko bank deposits, track 6.0% provider fees, and clear merchant receivables"
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      <div style={{ marginTop: 20, display: 'flex', gap: 12, alignItems: 'center' }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: '#475467' }}>Filter Status:</label>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
        >
          <option value="">All Batches</option>
          <option value="pending">Pending Settlement</option>
          <option value="settled">Settled / Reconciled</option>
        </select>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading settlements...</p>
          </div>
        ) : settlements.length === 0 ? (
          <Card>
            <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
              <h4>No Koko settlement batches found</h4>
              <p>Settlement batches appear here when customer invoices are paid via Koko Buy Now Pay Later.</p>
            </div>
          </Card>
        ) : (
          <Card>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                  <th style={{ padding: '12px 16px' }}>Batch ID</th>
                  <th style={{ padding: '12px 16px' }}>Gross Sales</th>
                  <th style={{ padding: '12px 16px' }}>Koko Fee (6%)</th>
                  <th style={{ padding: '12px 16px' }}>Net Receivable</th>
                  <th style={{ padding: '12px 16px' }}>Bank Ref</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => (
                  <tr key={s._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{s.settlementBatch}</td>
                    <td style={{ padding: '12px 16px' }}>Rs {(s.grossAmountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: '12px 16px', color: '#b42318' }}>-Rs {(s.feeAmountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#027a48' }}>
                      Rs {(s.netSettlementCents / 100).toLocaleString()}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#475467' }}>{s.bankReference || '—'}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          padding: '4px 8px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: s.status == 'settled' ? '#ecfdf3' : '#fff9eb',
                          color: s.status === 'settled' ? '#027a48' : '#b54708',
                        }}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {s.status === 'pending' ? (
                        <button
                          onClick={() => setReconcileModal(s)}
                          style={{
                            background: '#445EE4',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          Reconcile Deposit
                        </button>
                      ) : (
                        <button
                          onClick={handleUndo(s._id)}
                          style={{
                            background: 'transparent',
                            color: '#b42318',
                            border: '1px solid #fda29b',
                            padding: '4px 10px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            fontSize: 12,
                          }}
                        >
                          Undo
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Reconcile Modal */}
      {reconcileModal && (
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
            <h3>Match Bank Deposit</h3>
            <p style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
              Net amount to match: <strong>Rs {(reconcileModal.netSettlementCents / 100).toLocaleString()}</strong>
            </p>

            <div style={{ marginTop: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                Bank Deposit Reference / Slip Number:
              </label>
              <input
                type="text"
                placeholder="e.g. HNB-DEP-998822"
                value={bankRef}
                onChange={(e) => setBankRef(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>

            <div style={{ marginTop: 20, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setReconcileModal(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleReconcile} disabled={!bankRef}>
                Confirm Reconciliation
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
