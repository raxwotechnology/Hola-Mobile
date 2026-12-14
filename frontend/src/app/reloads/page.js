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
import {
  listReloadSheets,
  recordDailyReloadSheet,
  listDistributorPayments,
  recordDistributorPayment,
} from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function ReloadsPage() {
  const [tab, setTab] = useState('sheets');
  const [sheets, setSheets] = useState(null);
  const [distributorPayments, setDistributorPayments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  // New sheet modal
  const [isSheetModalOpen, setIsSheetModalOpen] = useState(false);
  const [sheetForm, setSheetForm] = useState({
    date: new Date().toISOString().split('T')[0],
    operator: 'Dialog',
    denomination: 100,
    openingCount: 20,
    addedCount: 10,
    closingCount: 8,
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      if (tab === 'sheets') {
        const res = await listReloadSheets();
        setSheets(res.data || []);
      } else {
        const res = await listDistributorPayments();
        setDistributorPaymentsres.data;
      }
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else seterror(err.message || 'Failed to load reload records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        if (tab === 'sheets') {
          const res = await listReloadSheets();
          if (!ignore) setSheets(res.data || []);
        } else {
          const res = await listDistributorPayments();
          if (!ignore) setDistributorPayments(res.data || []);
        }
      } catch (err) {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load reload records.');
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [tab]);

  const handleSaveSheet = async () => {
    try {
      await recordDailyReloadSheet(sheetForm);
      setSuccess('Reload sheet recorded and reconciled');
      setIsSheetModalOpen(false);
      fetchData();
    } catch (err) {
      setError(err.message || 'Failed to save reload sheet');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view reload accountability." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Mobile Reloads & Cashier Cash Accountability"
        subtitle="Daily operator denomination sheets, sold stock reconciliation, distributor float, and payroll recovery"
        actions={
          tab == 'sheets' && (
            <Button variant="primary" onClick={() => setIsSheetModalOpen(true)}>
              + Record Daily Reload Sheet
            </Button>
          )
        }
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      {/* Tabs */}
      <div style={{ marginTop: 20, display: 'flex', gap: 12 }}>
        <button
          onClick={() => setTab('sheets')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'sheets' ? '#445EE4' : '#eaecf0',
            color: tab === 'sheets' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Daily Reload Sheets
        </button>
        <button
          onClick={() => setTab('distributor')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'distributor' ? '#445EE4' : '#eaecf0',
            color: tab === 'distributor' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Distributor Float Payments
        </button>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading reload records...</p>
          </div>
        ) : tab === 'sheets' ? (
          sheets.length === 0 ? (
            <Card>
              <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
                <h4>No daily reload sheets recorded</h4>
                <p>Record operator denomination cards (Opening + Added - Closing = Sold) to reconcile daily float.</p>
              </div>
            </Card>
          ) : (
            <Card>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                    <th style={{ padding: '12px 16px' }}>Date</th>
                    <th style={{ padding: '12px 16px' }}>Operator</th>
                    <th style={{ padding: '12px 16px' }}>Denom</th>
                    <th style={{ padding: '12px 16px' }}>Opening</th>
                    <th style={{ padding: '12px 16px' }}>Added</th>
                    <th style={{ padding: '12px 16px' }}>Closing</th>
                    <th style={{ padding: '12px 16px' }}>Sold</th>
                    <th style={{ padding: '12px 16px' }}>Gross Value</th>
                    <th style={{ padding: '12px 16px' }}>Commission</th>
                  </tr>
                </thead>
                <tbody>
                  {sheets.map((s) => (
                    <tr key={s._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                      <td style={{ padding: '12px 16px' }}>{s.date}</td>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>{s.operator}</td>
                      <td style={{ padding: '12px 16px' }}>Rs {s.denomination}</td>
                      <td style={{ padding: '12px 16px' }}>{s.openingCount}</td>
                      <td style={{ padding: '12px 16px', color: '#027a48' }}>+{s.addedCount}</td>
                      <td style={{ padding: '12px 16px' }}>{s.closingCount}</td>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#445EE4' }}>{s.soldCount}</td>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>Rs {(s.grossValueCents / 100).toLocaleString()}</td>
                      <td style={{ padding: '12px 16px', color: '#027a48' }}>Rs {(s.commissionCents / 100).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
        ) : (
          <Card>
            <h4>Distributor Float Acquisition</h4>
            <p style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
              Float acquisition payments are stored separately from operating expenses and post to reloading float asset accounts.
            </p>
          </Card>
        )}
      </div>

      {/* New Sheet Modal */}
      {isSheetModalOpen && (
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
          <div style={{ background: '#fff', borderRadius: 16, width: 480, padding: 24 }}>
            <h3>Record Operator Daily Reload</h3>
            <p style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
              Sold = Opening + Added - Closing
            </p>

            <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Operator:</label>
                <select
                  value={sheetForm.operator}
                  onChange={(e) => setSheetForm({ ...sheetForm, operator: e.target.value })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                >
                  <option value="Dialog">Dialog</option>
                  <option value="Mobitel">Mobitel</option>
                  <option value="Airtel">Airtel</option>
                  <option value="Hutch">Hutch</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Denomination (Rs):</label>
                <input
                  type="number"
                  value={sheetForm.denomination}
                  onChange={(e) => setSheetForm({ ...sheetForm, denomination: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Opening Count:</label>
                <input
                  type="number"
                  value={sheetForm.openingCount}
                  onChange={(e) => setSheetForm({ ...sheetForm, openingCount: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Added Count:</label>
                <input
                  type="number"
                  value={sheetForm.addedCount}
                  onChange={(e) => setSheetForm({ ...sheetForm, addedCount: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Evening Closing Count:</label>
                <input
                  type="number"
                  value={sheetForm.closingCount}
                  onChange={(e) => setSheetForm({ ...sheetForm, closingCount: Number(e.target.value) })}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
                />
              </div>
            </div>

            <div style={{ marginTop: 20, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setIsSheetModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSaveSheet}>
                Record Sheet
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
