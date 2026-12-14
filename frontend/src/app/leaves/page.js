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
  getLeaveBalance,
  applyLeave,
  approveLeave,
  rejectLeave,
  cancelLeave,
  listLeaves,
  getTeamLeaveCalendar,
} from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function LeavesPage() {
  const [requests, setRequests] = useState([]);
  const [balances, setBalances] = useState({ annual: 0, casual: 0, medical: 0, unpaid: 0 });
  const [calendarLeaves, setCalendarLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const [activeTab, setActiveTab] = useState('requests');
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);

  // Leave application form
  const [form, setForm] = useState({
    leaveType: 'annual',
    startDate: '',
    endDate: '',
    isHalfDay: false,
    halfDaySession: 'morning',
    days: 1,
    reason: '',
    documentUrl: '',
  });

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      setIsAccessDenied(false);

      const [reqRes, balRes] = Promise.all([
        listLeaves({ limit: 50 }),
        getLeaveBalance(),
      ]);

      setRequests(reqRes.items || []);
      if (balRes.data) setBalances(balRes.data);
    } catch (err) {
      if (err.status === 403 || err.code === 'FORBIDDEN') {
        setIsAccessDenied(true);
      } else {
        setError(err.message || 'Failed to load leave records');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    Promise.all([
      listLeaves({ limit: 50 }),
      getLeaveBalance(),
    ])
      .then(([reqRes, balRes]) => {
        if (!ignore) {
          setRequests(reqRes.items || []);
          if (balRes.data) setBalances(balRes.data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403 || err.code === 'FORBIDDEN') {
            setIsAccessDenied(true);
          } else {
            setError(err.message || 'Failed to load leave records');
          }
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    if (activeTab === 'calendar') {
      getTeamLeaveCalendar()
        .then((res) => {
          if (!ignore) setCalendarLeavesres.data;
        })
        .catch(() => {});
    }
    return () => {
      ignore = true;
    };
  }, [activeTab]);

  const handleApplySubmit = async (e) => {
    try {
      setLoading(true);
      setError('');
      await applyLeave(form);
      setSuccess('Leave request submitted successfully!');
      setIsApplyModalOpen(false);
      setForm({
        leaveType: 'annual',
        startDate: '',
        endDate: '',
        isHalfDay: false,
        halfDaySession: 'morning',
        days: 1,
        reason: '',
        documentUrl: '',
      });
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to apply for leave');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id) => {
    const reason = window.prompt('Optional approval note / comment:') || '';
    try {
      setloading(true);
      setError('');
      await approveLeave(id, reason);
      setSuccess('Leave request approved and balance deducted.');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to approve leave');
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async (id) => {
    const reason = window.prompt('Enter reason for rejection (required):');
    if (!reason) return;
    try {
      setLoading(true);
      setError('');
      await rejectLeave(id, reason);
      setSuccess('Leave request rejected.');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to reject leave');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async (id) => {
    if (!window.confirm('Are you sure you want to cancel this leave request?')) return;
    try {
      setLoading(true);
      setError('');
      await cancelLeave(id, 'Cancelled by user');
      setSuccess('Leave request cancelled and balance restored.');
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to cancel leave');
    }
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader chip="Leave Management">
          <Link href="/">← Dashboard</Link>
        </AppHeader>
        <main className={styles.main}>
          <AccessDenied actionName="manage employee leaves" />
        </main>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppHeader chip="Leave Management">
        <Link href="/">← Dashboard</Link>
      </AppHeader>

      <main className={styles.main}>
        <div className={styles.topBar}>
          <div>
            <h1 className={styles.headerTitle}>Leave Management & Balance Ledger</h1>
            <p className={styles.headerSub}>
              Ledger-derived leave balances, workflow decision trail, team calendar, and cancellations
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link href="/attendance">
              <Button variant="secondary">Attendance & Shifts →</Button>
            </Link>
            <Button onClick={() => setIsApplyModalOpen(true)}>+ Apply for Leave</Button>
          </div>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        {/* Balance Cards */}
        <div className={styles.detailGrid} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div className={styles.detailCard} style={{ textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 13, textTransform: 'uppercase', fontWeight: 600 }}>Annual Leave</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#2563eb', margin: '8px 0' }}>{balances.annual}</div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>Days Remaining (Ledger Derived)</div>
          </div>

          <div className={styles.detailCard} style={{ textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 13, textTransform: 'uppercase', fontWeight: 600 }}>Casual Leave</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#15803d', margin: '8px 0' }}>{balances.casual}</div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>Days Remaining</div>
          </div>

          <div className={styles.detailCard} style={{ textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 13, textTransform: 'uppercase', fontWeight: 600 }}>Medical Leave</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#7c3aed', margin: '8px 0' }}>{balances.medical}</div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>Days Remaining</div>
          </div>

          <div className={styles.detailCard} style={{ textAlign: 'center' }}>
            <div style={{ color: '#6b7280', fontSize: 13, textTransform: 'uppercase', fontWeight: 600 }}>Unpaid Leave</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: '#4b5563', margin: '8px 0' }}>{balances.unpaid}</div>
            <div style={{ fontSize: 12, color: '#6b7280' }}>Days Taken (Subject to approval)</div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className={styles.tabNav}>
          <button
            className={`${styles.tabBtn} ${activeTab === 'requests' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('requests')}
          >
            Leave Requests & History
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === 'calendar' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('calendar')}
          >
            Team Leave Calendar
          </button>
        </div>

        {/* Tab 1: Requests Table */}
        {activeTab === 'requests' && (
          <Card title="Leave Requests">
            {loading && requests.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <Spinner />
                <p style={{ marginTop: 8, color: '#6b7280' }}>Loading requests...</p>
              </div>
            ) : requests.length === 0 ? (
              <p style={{ color: '#6b7280', padding: 20 }}>No leave applications submitted yet.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className={styles.staffTable}>
                  <thead>
                    <tr>
                      <th>Staff Member</th>
                      <th>Type</th>
                      <th>Dates</th>
                      <th>Duration</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r._id}>
                        <td>
                          <div className={styles.staffMember}>
                            <div className={styles.avatar}>
                              {r.userId?.name?.[0].toUpperCase() || '?'}
                            </div>
                            <div>
                              <div className={styles.staffName}>{r.userId?.name || 'Unknown'}</div>
                              <div className={styles.staffEmail}>{r.userId?.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong style={{ textTransform: 'capitalize' }}>{r.leaveType}</strong>
                        </td>
                        <td>
                          <div>{new Date(r.startDate).toLocaleDateString()}</div>
                          {r.endDate && r.endDate != r.startDate && (
                            <div style={{ fontSize: 12, color: '#6b7280' }}>to {new Date(r.endDate).toLocaleDateString()}</div>
                          )}
                        </td>
                        <td>
                          <strong>{r.days} day{r.days > 1 ? 's' : ''}</strong>
                          {r.isHalfDay && <span style={{ fontSize: 12, color: '#6b7280' }}> ({r.halfDaySession})</span>}
                        </td>
                        <td>
                          <div>{r.reason}</div>
                          {r.rejectionReason && (
                            <div style={{ fontSize: 12, color: '#b91c1c' }}>Rejection: &quot;{r.rejectionReason}&quot;</div>
                          )}
                        </td>
                        <td>
                          <span
                            className={`${styles.badge} ${
                              r.status === 'approved'
                                ? styles.badgeActive
                                : r.status === 'rejected'
                                ? styles.badgeInactive
                                : styles.badgeProbation
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className={styles.actions} style={{ justifyContent: 'flex-end' }}>
                            {r.status === 'pending' && (
                              <>
                                <Button
                                  style={{ padding: '6px 10px', fontSize: 12 }}
                                  onClick={() => handleApprove(r._id)}
                                >
                                  Approve
                                </Button>
                                <Button
                                  variant="danger"
                                  style={{ padding: '6px 10px', fontSize: 12 }}
                                  onClick={() => handleReject(r._id)}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {(r.status === 'approved' || r.status === 'pending') && (
                              <Button
                                variant="secondary"
                                style={{ padding: '6px 10px', fontSize: 12 }}
                                onClick={() => handleCancel(r._id)}
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {/* Tab 2: Team Leave Calendar */}
        {activeTab === 'calendar' && (
          <Card title="Team Schedule & Leave Calendar">
            {calendarLeaves.length === 0 ? (
              <p style={{ color: '#6b7280', padding: 20 }}>No approved or pending team leaves for this month.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
                {calendarLeaves.map((c) => (
                  <div
                    key={c._id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: 12,
                      background: '#f9fafb',
                      borderRadius: 8,
                      border: '1px solid #e5e7eb',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div className={styles.avatar}>{c.userId.name?.[0] || '?'}</div>
                      <div>
                        <strong>{c.userId?.name}</strong> · <span style={{ textTransform: 'capitalize' }}>{c.leaveType} Leave</span>
                        <div style={{ fontSize: 13, color: '#6b7280' }}>
                          {new Date(c.startDate).toLocaleDateString()} to {new Date(c.endDate).toLocaleDateString()} ({c.days} days)
                        </div>
                      </div>
                    </div>
                    <span className={`${styles.badge} ${c.status === 'approved' ? styles.badgeActive : styles.badgeProbation}`}>
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Apply Modal */}
        {isApplyModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Apply for Leave</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsApplyModalOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleApplySubmit}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Field label="Leave Type" required as="select">
                    <select
                      value={form.leaveType}
                      onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                    >
                      <option value="annual">Annual Leave (Balance: {balances.annual} days)</option>
                      <option value="casual">Casual Leave (Balance: {balances.casual} days)</option>
                      <option value="medical">Medical Leave (Balance: {balances.medical} days)</option>
                      <option value="unpaid">Unpaid Leave</option>
                    </select>
                  </Field>

                  <div className={styles.formGrid}>
                    <Field label="Start Date" required>
                      <input
                        type="date"
                        required
                        value={form.startDate}
                        onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: form.endDate || e.target.value })}
                      />
                    </Field>

                    <Field label="End Date" required>
                      <input
                        type="date"
                        required
                        value={form.endDate}
                        onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                      />
                    </Field>
                  </div>

                  <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                      <input
                        type="checkbox"
                        checked={form.isHalfDay}
                        onChange={(e) => setForm({ ...form, isHalfDay: e.target.checked, days: e.target.checked ? 0.5 : 1 })}
                      />
                      Half Day Leave
                    </label>

                    {form.isHalfDay && (
                      <select
                        className={styles.selectInput}
                        value={form.halfDaySession}
                        onChange={(e) => setForm({ ...form, halfDaySession: e.target.value })}
                      >
                        <option value="morning">Morning Session</option>
                        <option value="afternoon">Afternoon Session</option>
                      </select>
                    )}
                  </div>

                  <Field label="Number of Days" required>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      required
                      value={form.days}
                      onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}
                    />
                  </Field>

                  <Field label="Reason for Leave" required>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Family wedding, medical consultation"
                      value={form.reason}
                      onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsApplyModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Submit Leave Application</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
