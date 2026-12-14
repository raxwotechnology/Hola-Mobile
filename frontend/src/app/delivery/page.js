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
import { listDeliveryJobs, updateDeliveryStatus, settleCodPayment } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function DeliveryPage() {
  const [jobs, setJobs] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedJob, setSelectedJob] = useState(null);
  const [signatureText, setSignatureText] = useState('');
  const [codAmount, setCodAmount] = useState('');

  const fetchJobs = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await listDeliveryJobs({ status: filterStatus || undefined });
      setJobs(res.items || []);
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to load delivery jobs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    listDeliveryJobs({ status: filterStatus || undefined })
      .then((res) => {
        if (!ignore) {
          setJobs(res.items || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load delivery jobs.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [filterStatus]);

  const handleStatusUpdate = async (status) => {
    if (!selectedJob) return;
    try {
      await updateDeliveryStatus(selectedJob._id, {
        status,
        signatureNote: signatureText || 'Recipient confirmed delivery',
        deliveredTo: selectedJob.recipientName,
      });
      setSuccess(`Job marked as ${status}`);
      setSelectedJob(null);
      fetchJobs();
    } catch (err) {
      setError(err.message || 'Failed to update delivery status');
    }
  };

  const handleSettleCod = async (job) => {
    const amount = Number(codAmount) || job.codAmountCents;
    try {
      await settleCodPayment(job._id, amount);
      setsuccess(`COD payment of Rs ${(amount / 100).toLocaleString()} settled`);
      setSelectedJob(null);
      fetchJobs();
    } catch (err) {
      setError(err.message || 'Failed to settle COD');
    }
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view delivery dispatch." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Delivery Dispatch Board"
        subtitle="Manage in-house and courier deliveries, driver assignments, and COD handover"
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
          <option value="">All Jobs</option>
          <option value="pending">Pending</option>
          <option value="assigned">Assigned</option>
          <option value="in_transit">In Transit</option>
          <option value="delivered">Delivered</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading dispatch board...</p>
          </div>
        ) : jobs.length === 0 ? (
          <Card>
            <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
              <h4>No delivery jobs found</h4>
              <p>There are no delivery jobs currently awaiting dispatch.</p>
            </div>
          </Card>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
            {jobs.map((job) => (
              <Card key={job._id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: '#445EE4' }}>{job.jobCode}</span>
                  <span
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      background: job.status === 'delivered' ? '#ecfdf3' : '#eff8ff',
                      color: job.status === 'delivered' ? '#027a48' : '#175cd3',
                    }}
                  >
                    {job.status}
                  </span>
                </div>

                <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.6 }}>
                  <div><strong>Recipient:</strong> {job.recipientName} ({job.recipientPhone})</div>
                  <div><strong>Address:</strong> {job.destinationAddress}</div>
                  <div><strong>Driver:</strong> {job.driverId.name || 'Unassigned'}</div>
                  {job.codAmountCents > 0 && (
                    <div style={{ color: '#b42318', fontWeight: 600 }}>
                      COD Due: Rs {(job.codAmountCents / 100).toLocaleString()}{' '}
                      {job.isCodSettled ? '(Settled)' : '(Pending Collection)'}
                    </div>
                  )}
                </div>

                <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
                  {job.status === 'pending' || job.status === 'assigned' ? (
                    <Button variant="secondary" size="small" onClick={() => handleStatusUpdate('in_transit')}>
                      Start Transit
                    </Button>
                  ) : null}
                  {job.status === 'in_transit' ? (
                    <Button variant="primary" size="small" onClick={() => setSelectedJob(job)}>
                      Complete Delivery
                    </Button>
                  ) : null}
                  {job.status === 'delivered' && job.codAmountCents > 0 && !job.isCodSettled ? (
                    <Button variant="primary" size="small" onClick={() => handleSettleCod(job)}>
                      Settle COD Handover
                    </Button>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Proof of Delivery Modal */}
      {selectedJob && (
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
            <h3>Confirm Proof of Delivery</h3>
            <p style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
              Job {selectedJob.jobCode} for {selectedJob.recipientName}
            </p>

            <div style={{ marginTop: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                Recipient Confirmation / Signature Note:
              </label>
              <input
                type="text"
                placeholder="e.g. Received by customer in person"
                value={signatureText}
                onChange={(e) => setSignatureText(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
              />
            </div>

            <div style={{ marginTop: 20, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setSelectedJob(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => handleStatusUpdate('delivered')}>
                Confirm Delivered
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
