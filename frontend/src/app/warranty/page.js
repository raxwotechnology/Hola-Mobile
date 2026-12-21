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
import { listWarranties, listRmaClaims, getPublicWarranty, inspectRmaClaim } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function WarrantyPage() {
  const [tab, setTab] = useState('warranties');
  const [warranties, setWarranties] = useState([]);
  const [rmaClaims, setRmaClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  // Public lookup
  const [imeiQuery, setImeiQuery] = useState('');
  const [publicResult, setPublicResult] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError('');
      if (tab === 'warranties') {
        const res = await listWarranties();
        setWarranties(res.items || []);
      } else {
        const res = await listRmaClaims();
        setRmaClaims(res.items || []);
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
        if (tab === 'warranties') {
          const res = await listWarranties();
          if (!ignore) setWarranties(res.items || []);
        } else {
          const res = listRmaClaims();
          if (!ignore) setRmaClaims(res.items || []);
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

  const handlePublicLookup = async () => {
    if (!imeiQuery.trim()) return;
    try {
      setLookupLoading(true);
      setPublicResult(null);
      setError('');
      const res = await getPublicWarranty(imeiQuery.trim());
      setPublicResult(res.data);
    } catch (err) {
      setError(err.message || 'Verification lookup failed');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleInspect = async (id, result) => {
    try {
      await inspectRmaClaim(id, {
        inspectionResult: result,
        notes: `Inspected as ${result}`,
      });
      setSuccess(`Claim updated with result: ${result}`);
      fetchData();
    } catch (err) {
      setError(err.message || 'Failed to update RMA inspection');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view warranty or RMA claims." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Warranty & RMA Service Center"
        subtitle="Track IMEI hardware warranties, customer RMA claims, and device inspections"
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      {/* Public Warranty Lookup Tester */}
      <Card style={{ marginTop: 20 }}>
        <h4>🔍 Public IMEI Warranty Lookup</h4>
        <p style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
          Privacy-safe verification tool. Returns device validity without exposing customer details or costs.
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <input
            type="text"
            placeholder="Enter 15-digit IMEI to verify..."
            value={imeiQuery}
            onChange={(e) => setImeiQuery(e.target.value)}
            style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
          />
          <Button variant="primary" onClick={handlePublicLookup} disabled={lookupLoading}>
            {lookupLoading ? 'Checking...' : 'Verify IMEI'}
          </Button>
        </div>

        {publicResult && (
          <div style={{ marginTop: 16, padding: 12, borderRadius: 8, background: publicResult.found ? '#ecfdf3' : '#fef3f2' }}>
            {publicResult.found ? (
              <div>
                <strong style={{ color: '#027a48' }}>✓ Active Warranty Found</strong>
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  Device: <strong>{publicResult.productName}</strong> | Status: <strong>{publicResult.status}</strong> | Valid Until: <strong>{new Date(publicResult.validUntil).toLocaleDateString()}</strong>
                </div>
              </div>
            ) : (
              <span style={{ color: '#b42318' }}>✗ {publicResult.message}</span>
            )}
          </div>
        )}
      </Card>

      {/* Tabs */}
      <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
        <button
          onClick={() => setTab('warranties')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'warranties' ? '#445EE4' : '#eaecf0',
            color: tab === 'warranties' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Registered Warranties
        </button>
        <button
          onClick={() => setTab('rma')}
          style={{
            padding: '8px 16px',
            borderRadius: 8,
            border: 'none',
            background: tab === 'rma' ? '#445EE4' : '#eaecf0',
            color: tab == 'rma' ? '#fff' : '#344054',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          RMA Claims & Inspections
        </button>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading records...</p>
          </div>
        ) : tab === 'warranties' ? (
          warranties.length === 0 ? (
            <Card>
              <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
                <h4>No registered warranties found</h4>
                <p>Warranties are automatically generated when IMEI devices are sold.</p>
              </div>
            </Card>
          ) : (
            <Card>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                    <th style={{ padding: '12px 16px' }}>Warranty #</th>
                    <th style={{ padding: '12px 16px' }}>IMEI</th>
                    <th style={{ padding: '12px 16px' }}>Product</th>
                    <th style={{ padding: '12px 16px' }}>Term</th>
                    <th style={{ padding: '12px 16px' }}>Valid Until</th>
                    <th style={{ padding: '12px 16px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {warranties.map((w) => (
                    <tr key={w._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>{w.warrantyCode}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'monospace' }}>{w.imei}</td>
                      <td style={{ padding: '12px 16px' }}>{w.productName}</td>
                      <td style={{ padding: '12px 16px' }}>{w.termMonths} mos</td>
                      <td style={{ padding: '12px 16px' }}>{new Date(w.validUntil).toLocaleDateString()}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: w.status === 'active' ? '#ecfdf3' : '#fef3f2',
                            color: w.status === 'active' ? '#027a48' : '#b42318',
                          }}
                        >
                          {w.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
        ) : (
          rmaClaims.length === 0 ? (
            <Card>
              <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
                <h4>No RMA claims found</h4>
                <p>Submit claims for returned or defective customer units requiring inspection.</p>
              </div>
            </Card>
          ) : (
            <Card>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                    <th style={{ padding: '12px 16px' }}>Claim #</th>
                    <th style={{ padding: '12px 16px' }}>IMEI / Barcode</th>
                    <th style={{ padding: '12px 16px' }}>Fault</th>
                    <th style={{ padding: '12px 16px' }}>Result</th>
                    <th style={{ padding: '12px 16px' }}>Status</th>
                    <th style={{ padding: '12px 16px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rmaClaims.map((r) => (
                    <tr key={r._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>{r.claimNumber}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'monospace' }}>{r.imei || r.barcode}</td>
                      <td style={{ padding: '12px 16px' }}>{r.faultReported}</td>
                      <td style={{ padding: '12px 16px', textTransform: 'capitalize' }}>{r.inspectionResult.replace('_', ' ')}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: r.status === 'inspected' ? '#ecfdf3' : '#fff9eb',
                            color: r.status === 'inspected' ? '#027a48' : '#b54708',
                          }}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        {r.status === 'submitted' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <Button size="small" variant="secondary" onClick={() => handleInspect(r._id, 'restored_sellable')}>
                              Restore Sellable
                            </Button>
                            <Button size="small" variant="secondary" onClick={() => handleInspect(r._id, 'defective_supplier_return')}>
                              Defective
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
        )}
      </div>
    </div>
  );
}
