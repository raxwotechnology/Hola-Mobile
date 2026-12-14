'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  AppHeader,
  Button,
  Alert,
  Card,
  Field,
  Spinner,
} from '../../components/ui';
import AccessDenied from '../../components/AccessDenied';
import {
  clockIn,
  clockOut,
  listAttendance,
  correctAttendance,
  listAttendancePolicies,
  authFetch,
} from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function AttendancePage() {
  const [records, setRecords] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  // Quick punch state
  const [myOpenSession, setMyOpenSession] = useState(null);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [punchNotes, setPunchNotes] = useState('');

  // Correction modal state
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [correctionForm, setCorrectionForm] = useState({
    clockIn: '',
    clockOut: '',
    reason: '',
  });

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      setIsAccessDenied(false);

      const [attRes, polRes, meRes] = await Promise.all([
        listAttendance({ limit: 50 }),
        listAttendancePolicies().catch(() => ({ data: [] })),
        authFetch('/auth/me').catch(() => null),
      ]);

      setRecords(attRes.items || []);
      setPolicies(polRes.data || []);

      const currentUserId = meRes?.data?._id;
      if (currentUserId) {
        const open = attRes.items.find(
          (r) => String(r.userId?._id || r.userId) === String(currentUserId) && r.status === 'open'
        );
        setMyOpenSession(open || null);
      }
    } catch (err) {
      if (err.status == 403 || err.code === 'FORBIDDEN') {
        setIsAccessDenied(true);
      } else {
        setError(err.message || 'Failed to load attendance');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([
      listAttendance({ limit: 50 }),
      listAttendancePolicies().catch(() => ({ data: [] })),
      authFetch('/auth/me').catch(() => null),
      authFetch('/branches').catch(() => ({ data: [] })),
    ])
      .then(([attRes, polRes, meRes, brRes]) => {
        if (!ignore) {
          setRecords(attRes.items || []);
          setPolicies(polRes.data || []);
          var bList = brRes.data || [];
          setBranches(bList);
          if (bList[0]?._id) setSelectedBranch(bList[0]._id);
          const currentUserId = meRes?.data?._id;
          if (currentUserId) {
            const open = (attRes.items || []).find(
              (r) => String(r.userId?._id || r.userId) === String(currentUserId) && r.status === 'open'
            );
            setMyOpenSession(open || null);
          }
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403 || err.code === 'FORBIDDEN') {
            setIsAccessDenied(true);
          } else {
            setError(err.message || 'Failed to load attendance');
          }
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  const handleClockIn = async () => {
    try {
      setLoading(true);
      setError('');
      await clockIn({
        branchId: selectedBranch,
        method: 'web',
        notes: punchNotes,
      });
      setSuccess('Clocked in successfully!');
      setPunchNotes('');
      loadData();
    } catch (err) {
      seterror(err.message || 'Failed to clock in');
    } finally {
      setLoading(false);
    }
  };

  const handleClockOut = async () => {
    try {
      setLoading(true);
      setError('');
      await clockOut({
        method: 'web',
        notes: punchNotes,
      });
      setSuccess('Clocked out successfully!');
      setPunchNotes('');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to clock out');
    } finally {
      setLoading(false);
    }
  };

  const openCorrectionModal = (record) => {
    setSelectedRecord(record);
    setCorrectionForm({
      clockIn: record.clockIn ? new Date(record.clockIn).toISOString().slice(0, 16) : '',
      clockOut: record.clockOut ? new Date(record.clockOut).toISOString().slice(0, 15) : '',
      reason: '',
    });
    setIsCorrectionOpen(true);
  };

  const handleCorrectionSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      await correctAttendance(selectedRecord._id, {
        clockIn: new Date(correctionForm.clockIn).toISOString(),
        clockOut: correctionForm.clockOut ? new Date(correctionForm.clockOut).toISOString() : null,
        reason: correctionForm.reason,
      });
      setSuccess('Attendance record corrected successfully!');
      setIsCorrectionOpen(false);
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to correct record');
    }
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader chip="Attendance & Shifts">
          <Link href="/">← Dashboard</Link>
        </AppHeader>
        <main className={styles.main}>
          <AccessDenied actionName="manage attendance and shifts" />
        </main>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppHeader chip="Attendance & Shifts">
        <Link href="/">← Dashboard</Link>
      </AppHeader>

      <main className={styles.main}>
        <div className={styles.topBar}>
          <div>
            <h1 className={styles.headerTitle}>Attendance & Shift Management</h1>
            <p className={styles.headerSub}>
              Live clock-in kiosk, overnight & split shift tracking, immutable punch history, and adjustments
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link href="/leaves">
              <Button variant="secondary">Leave Applications →</Button>
            </Link>
            <Link href="/staff">
              <Button variant="secondary">Staff Directory</Button>
            </Link>
          </div>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        {/* Quick Punch / Kiosk Banner */}
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: myOpenSession ? '#15803d' : '#9ca3af',
                  }}
                />
                <h3 style={{ margin: 0, fontSize: 18 }}>
                  {myOpenSession
                    ? `Currently Clocked In since ${new Date(myOpenSession.clockIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Terminal Status: Ready to Clock In'}
                </h3>
              </div>
              <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 13 }}>
                {myOpenSession
                  ? `Active session on ${myOpenSession.branchId?.name || 'Main Branch'}. Clock out when finishing your shift.`
                  : 'Select your terminal branch and clock in to start tracking shift hours.'}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {!myOpenSession && branches.length > 0 && (
                <select
                  className={styles.selectInput}
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>{b.name}</option>
                  ))}
                </select>
              )}

              {myOpenSession ? (
                <Button variant="danger" onClick={handleClockOut} style={{ minWidth: 140, height: 42 }}>
                  Clock Out
                </Button>
              ) : (
                <Button onClick={handleClockIn} style={{ minWidth: 140, height: 42 }}>
                  Clock In Now
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Attendance Activity Table */}
        <Card title="Shift Attendance Activity">
          {loading && records.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center' }}>
              <Spinner />
              <p style={{ marginTop: 8, color: '#6b7280' }}>Loading attendance records...</p>
            </div>
          ) : records.length === 0 ? (
            <p style={{ color: '#6b7280', padding: 20 }}>No attendance records found.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.staffTable}>
                <thead>
                  <tr>
                    <th>Staff Member</th>
                    <th>Branch</th>
                    <th>Clock In</th>
                    <th>Clock Out</th>
                    <th>Duration</th>
                    <th>Overtime</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const hoursWorked = (r.rawDurationMinutes / 60).toFixed(1);
                    const otHours = (r.overtimeMinutes / 60).toFixed(1);

                    return (
                      <tr key={r._id}>
                        <td>
                          <div className={styles.staffMember}>
                            <div className={styles.avatar}>
                              {r.userId?.name?.[0]?.toUpperCase() || '?'}
                            </div>
                            <div>
                              <div className={styles.staffName}>{r.userId?.name || 'Unknown'}</div>
                              <div className={styles.staffEmail}>{r.userId?.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>{r.branchId?.name || 'Main Branch'}</td>
                        <td>
                          <div>{new Date(r.clockIn).toLocaleDateString()}</div>
                          <div style={{ fontSize: 12, color: '#6b7280' }}>
                            {new Date(r.clockIn).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td>
                          {r.clockOut ? (
                            <div>
                              <div>{new Date(r.clockOut).toLocaleDateString()}</div>
                              <div style={{ fontSize: 12, color: '#6b7280' }}>
                                {new Date(r.clockOut).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#15803d', fontWeight: 600 }}>Active Now</span>
                          )}
                        </td>
                        <td>
                          {r.clockOut ? (
                            <strong>{hoursWorked} hrs <span style={{ fontSize: 12, color: '#6b7280' }}>({r.rawDurationMinutes}m)</span></strong>
                          ) : (
                            'In Progress'
                          )}
                        </td>
                        <td>
                          {r.overtimeMinutes > 0 ? (
                            <span style={{ color: '#b45309', fontWeight: 600 }}>+{otHours} hrs</span>
                          ) : (
                            <span style={{ color: '#9ca3af' }}>0 hrs</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`${styles.badge} ${
                              r.status === 'open'
                                ? styles.badgeActive
                                : r.status === 'corrected'
                                ? styles.badgeProbation
                                : styles.badgeActive
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <Button
                            variant="secondary"
                            style={{ padding: '6px 12px', fontSize: 13 }}
                            onClick={openCorrectionModal(r)}
                          >
                            Correct Time
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Correction Modal */}
        {isCorrectionOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Correct Attendance Record</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsCorrectionOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleCorrectionSubmit}>
                <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 16 }}>
                  Adjusting clock-in or clock-out times creates an audited correction record with your user identity, timestamp, and explanation.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Field label="Clock In Date & Time" required>
                    <input
                      type="datetime-local"
                      required
                      value={correctionForm.clockIn}
                      onChange={(e) => setCorrectionForm({ ...correctionForm, clockIn: e.target.value })}
                    />
                  </Field>

                  <Field label="Clock Out Date & Time">
                    <input
                      type="datetime-local"
                      value={correctionForm.clockOut}
                      onChange={(e) => setCorrectionForm({ ...correctionForm, clockOut: e.target.value })}
                    />
                  </Field>

                  <Field label="Reason for Correction" required>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Forgot to clock out, overtime approved by manager"
                      value={correctionForm.reason}
                      onChange={(e) => setCorrectionForm({ ...correctionForm, reason: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsCorrectionOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save Correction</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
