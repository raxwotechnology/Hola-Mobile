'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AppHeader,
  Button,
  Alert,
  Card,
  Field,
  Spinner,
} from '../../../components/ui';
import AccessDenied from '../../../components/AccessDenied';
import {
  getStaff,
  updateStaff,
  getStaffPrivateHr,
  updateStaffPrivateHr,
  getStaffHistory,
  setStaffPosPin,
  authFetch,
} from '../../../lib/api';
import styles from '../staff.module.css';

export default function StaffDetailPage() {
  const { id } = useParams();
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const [activeTab, setActiveTab] = useState('overview');

  // Modals & form state
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [salaryForm, setSalaryForm] = useState({
    baseSalaryLKR: '',
    effectiveSalaryDate: new Date().toISOString().split('T')[0],
    salaryReason: '',
  });

  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({
    branchId: '',
    branchReason: '',
  });

  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinForm, setPinForm] = useState({
    pin: '',
    confirmPin: '',
  });

  // Private HR state
  const [privateHr, setPrivateHr] = useState(null);
  const [loadingPrivateHr, setLoadingPrivateHr] = useState(false);
  const [isEditPrivateHrOpen, setIsEditPrivateHrOpen] = useState(false);
  const [privateHrForm, setPrivateHrForm] = useState({
    bankName: '',
    branchName: '',
    accountHolderName: '',
    accountNumber: '',
    swiftCode: '',
  });

  // History timeline
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Meta
  const [branches, setBranches] = useState([]);

  const loadStaff = async () => {
    try {
      setLoading(true);
      setError('');
      setIsAccessDenied(false);

      const res = await getStaff(id);

      console.log('DEBUG', res);
      setStaff(res.data);
      setSalaryForm((prev) => ({
        ...prev,
        baseSalaryLKR: String(Math.round(Number(res.data?.baseSalaryCents || 0) / 100)),
      }));
    } catch (err) {
      if (err.status === 403 || err.code === 'FORBIDDEN') {
        setIsAccessDenied(true);
      } else {
        setError(err.message || 'Failed to load staff details');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    if (id) {
      getStaff(id)
        .then((res) => {
          if (!ignore) {
            setStaff(res.data);
            setSalaryForm((prev) => ({
              ...prev,
              baseSalaryLKR: String(Math.round(Number(res.data?.baseSalaryCents || 0) / 100)),
            }));
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!ignore) {
            if (err.status === 403 || err.code === 'FORBIDDEN') {
              setIsAccessDenied(true);
            } else {
              setError(err.message || 'Failed to load staff details');
            }
            setLoading(false);
          }
        });

      authFetch('/branches')
        .then((res) => {
          if (!ignore) setBranchesres.data;
        })
        .catch(() => {});
    }
    return () => {
      ignore = true;
    };
  }, [id]);

  useEffect(() => {
    let ignore = false;
    if (activeTab === 'private_hr' && !privateHr && id) {
      getStaffPrivateHr(id)
        .then((res) => {
          if (!ignore) {
            setPrivateHr(res.data);
            setPrivateHrForm({
              bankName: res.data?.bankDetails?.bankName || '',
              branchName: res.data.bankDetails?.branchName || '',
              accountHolderName: res.data?.bankDetails?.accountHolderName || '',
              accountNumber: res.data?.bankDetails?.accountNumber || '',
              swiftCode: res.data?.bankDetails?.swiftCode || '',
            });
            setLoadingPrivateHr(false);
          }
        })
        .catch((err) => {
          if (!ignore) {
            setError(err.message || 'Failed to load private HR details');
            setLoadingPrivateHr(false);
          }
        });
    }

    if (activeTab === 'history' && id) {
      getStaffHistory(id)
        .then((res) => {
          if (!ignore) {
            setHistory(res.data || []);
            setLoadingHistory(false);
          }
        })
        .catch((err) => {
          if (!ignore) {
            setError(err.message || 'Failed to load staff history');
            setLoadingHistory(false);
          }
        });
    }

    return () => {
      ignore = true;
    };
  }, []);

  const handleSalarySubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      var baseSalaryCents = Math.round(Number(salaryForm.baseSalaryLKR) * 100);
      await updateStaff(id, {
        baseSalaryCents,
        effectiveSalaryDate: salaryForm.effectiveSalaryDate,
        salaryReason: salaryForm.salaryReason,
      });
      setSuccess('Base salary revised successfully!');
      setIsSalaryModalOpen(false);
      loadStaff();
    } catch (err) {
      setError(err.message || 'Failed to update salary');
    } finally {
      setLoading(false);
    }
  };

  const handleBranchSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      await updateStaff(id, {
        branchId: branchForm.branchId,
        branchReason: branchForm.branchReason,
      });
      setSuccess('Branch reassigned successfully!');
      setIsBranchModalOpen(false);
      loadStaff();
    } catch (err) {
      setError(err.message || 'Failed to reassign branch');
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (e) => {
    try {
      setLoading(true);
      await setStaffPosPin(staff.userId?._id, pinForm.pin, pinForm.confirmPin);
      setSuccess('POS PIN configured successfully!');
      setIsPinModalOpen(false);
      setPinForm({ pin: '', confirmPin: '' });
    } catch (err) {
      setError(err.message || 'Failed to set POS PIN');
    } finally {
      setLoading(false);
    }
  };

  const handlePrivateHrSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      await updateStaffPrivateHr(id, {
        bankDetails: privateHrForm,
      });
      setSuccess('Private HR details updated and encrypted!');
      setIsEditPrivateHrOpen(false);
      const res = await getStaffPrivateHr(id);
      console.log('DEBUG', res);
      setPrivateHr(res.data);
    } catch (err) {
      setError(err.message || 'Failed to update private HR');
    } finally {
      setLoading(false);
    }
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader chip="Staff & HR">
          <Link href="/staff">← Staff Directory</Link>
        </AppHeader>
        <main className={styles.main}>
          <AccessDenied actionName="view this Staff Profile" />
        </main>
      </div>
    );
  }

  if (loading && !staff) {
    return (
      <div className={styles.container}>
        <AppHeader chip="Staff & HR">
          <Link href="/staff">← Staff Directory</Link>
        </AppHeader>
        <main className={styles.main} style={{ textAlign: 'center', padding: 60 }}>
          <Spinner />
          <p style={{ marginTop: 12, color: '#6b7280' }}>Loading staff profile...</p>
        </main>
      </div>
    );
  }

  const u = staff?.userId;
  const currentSalaryFormatted = (Number(staff?.baseSalaryCents || 0) / 100).toLocaleString('en-LK', {
    style: 'currency',
    currency: 'LKR',
  });

  return (
    <div className={styles.container}>
      <AppHeader chip="Staff & HR">
        <Link href="/staff">← Staff Directory</Link>
      </AppHeader>

      <main className={styles.main}>
        {/* Profile Header */}
        <div className={styles.topBar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div className={styles.avatar} style={{ width: 56, height: 56, fontSize: 22 }}>
              {u?.name?.[0]?.toUpperCase() || '?'}
            </div>
            <div>
              <h1 className={styles.headerTitle} style={{ fontSize: 22 }}>
                {u?.name}
                <span
                  className={`${styles.badge} ${u?.isActive ? styles.badgeActive : styles.badgeInactive}`}
                  style={{ marginLeft: 10, fontSize: 13, verticalAlign: 'middle' }}
                >
                  {u.isActive ? 'Active' : 'Inactive'}
                </span>
              </h1>
              <p className={styles.headerSub}>
                {staff?.department} · {staff?.designation || u?.roleId?.name} · {staff?.primaryBranch?.name || 'Unassigned'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <Button variant="secondary" onClick={() => setIsPinModalOpen(true)}>
              Set POS PIN
            </Button>
            <Button onClick={() => setIsSalaryModalOpen(true)}>
              Revise Salary
            </Button>
          </div>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        {/* Tab Navigation */}
        <div className={styles.tabNav}>
          <button
            className={`${styles.tabBtn} ${activeTab === 'overview' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview & Branches
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === 'salary' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('salary')}
          >
            Salary & History
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === 'private_hr' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('private_hr')}
          >
            Private HR Data
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === 'history' ? styles.tabBtnActive : ''}`}
            onClick={() => setActiveTab('history')}
          >
            Timeline & Audit
          </button>
        </div>

        {/* Tab 1: Overview */}
        {activeTab === 'overview' && (
          <div className={styles.detailGrid}>
            <div className={styles.detailCard}>
              <div className={styles.detailCardTitle}>Employment Profile</div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Email</span>
                <span className={styles.detailValue}>{u?.email}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Phone</span>
                <span className={styles.detailValue}>{u?.phone || 'Not provided'}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>NIC (Masked)</span>
                <span className={styles.detailValue} style={{ fontFamily: 'monospace' }}>{staff?.nic}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Department</span>
                <span className={styles.detailValue}>{staff?.department}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Designation</span>
                <span className={styles.detailValue}>{staff?.designation || 'None'}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Employment Status</span>
                <span className={styles.detailValue} style={{ textTransform: 'capitalize' }}>{staff?.employmentStatus}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Date of Joining</span>
                <span className={styles.detailValue}>
                  {staff.dateOfJoining ? new Date(staff.dateOfJoining).toLocaleDateString() : 'N/A'}
                </span>
              </div>
            </div>

            <div className={styles.detailCard}>
              <div className={styles.detailCardTitle}>
                <span>Branch Assignments</span>
                <Button variant="secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setIsBranchModalOpen(true)}>
                  Transfer Branch
                </Button>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>Primary Branch</span>
                <span className={styles.detailValue}><strong>{staff?.primaryBranch?.name || 'Unassigned'}</strong></span>
              </div>

              <div style={{ marginTop: 16 }}>
                <h5 style={{ margin: '0 0 10px', color: '#4b5563', fontSize: 13 }}>Assignment History</h5>
                {staff?.branchAssignments?.map((b) => (
                  <div key={b._id} className={styles.detailRow}>
                    <div>
                      <div>{b.branchId?.name} {b.isPrimary && <span style={{ fontSize: 11, color: '#2563eb' }}>(Primary)</span>}</div>
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        From {new Date(b.effectiveFrom).toLocaleDateString()}
                        {b.effectiveTo ? ` to ${new Date(b.effectiveTo).toLocaleDateString()}` : ' (Active)'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Salary & Compensation */}
        {activeTab === 'salary' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className={styles.detailCard}>
              <div className={styles.detailCardTitle}>
                <span>Base Salary (Current)</span>
                <Button onClick={() => setIsSalaryModalOpen(true)}>Revise Base Salary</Button>
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#15803d' }}>
                {currentSalaryFormatted}
              </div>
              <p style={{ margin: '6px 0 0', color: '#6b7280', fontSize: 13 }}>
                Base compensation calculated in integer cents with effective dating. Excludes variable commissions & allowances.
              </p>
            </div>

            <Card title="Salary Revision History">
              <div style={{ overflowX: 'auto' }}>
                <table className={styles.staffTable}>
                  <thead>
                    <tr>
                      <th>Base Salary</th>
                      <th>Effective From</th>
                      <th>Effective To</th>
                      <th>Reason / Notes</th>
                      <th>Revised By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff?.salaryHistory?.map((s) => (
                      <tr key={s._id}>
                        <td style={{ fontWeight: 600 }}>
                          {(Number(s.baseSalaryCents) / 100).toLocaleString('en-LK', { style: 'currency', currency: 'LKR' })}
                        </td>
                        <td>{new Date(s.effectiveFrom).toLocaleDateString()}</td>
                        <td>{s.effectiveTo ? new Date(s.effectiveTo).toLocaleDateString() : <span style={{ color: '#15803d', fontWeight: 600 }}>Current Active</span>}</td>
                        <td>{s.reason || 'None specified'}</td>
                        <td>{s.updatedBy?.name || 'System / Admin'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* Tab 3: Private HR Data (Encrypted) */}
        {activeTab === 'private_hr' && (
          <div className={styles.detailGrid}>
            <div className={styles.detailCard} style={{ gridColumn: 'span 2' }}>
              <div className={styles.detailCardTitle}>
                <span>Encrypted Banking & Legal Information (AES-256-GCM)</span>
                <Button variant="secondary" onClick={() => setIsEditPrivateHrOpen(true)}>
                  Edit Private Details
                </Button>
              </div>

              {loadingPrivateHr ? (
                <div style={{ padding: 30, textAlign: 'center' }}>
                  <Spinner />
                  <p style={{ marginTop: 8, color: '#6b7280' }}>Decrypting private HR records...</p>
                </div>
              ) : (
                <div className={styles.formGrid}>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>Unmasked NIC</span>
                    <span className={styles.detailValue} style={{ fontFamily: 'monospace' }}>
                      {privateHr?.nic || staff?.nic}
                    </span>
                  </div>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>Bank Name</span>
                    <span className={styles.detailValue}>{privateHr?.bankDetails?.bankName || 'Not recorded'}</span>
                  </div>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>Branch Name</span>
                    <span className={styles.detailValue}>{privateHr?.bankDetails?.branchName || 'Not recorded'}</span>
                  </div>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>Account Holder Name</span>
                    <span className={styles.detailValue}>{privateHr?.bankDetails?.accountHolderName || 'Not recorded'}</span>
                  </div>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>Account Number (Decrypted)</span>
                    <span className={styles.detailValue} style={{ fontFamily: 'monospace' }}>
                      {privateHr?.bankDetails?.accountNumber || 'Not recorded'}
                    </span>
                  </div>
                  <div className={styles.detailRow}>
                    <span className={styles.detailLabel}>SWIFT / BIC Code</span>
                    <span className={styles.detailValue}>{privateHr?.bankDetails?.swiftCode || 'Not recorded'}</span>
                  </div>
                </div>
              )}
            </div>

            <div className={styles.detailCard}>
              <div className={styles.detailCardTitle}>Emergency Contacts</div>
              {privateHr?.emergencyContacts?.length ? (
                privateHr.emergencyContacts.map((c, i) => (
                  <div key={i} className={styles.detailRow}>
                    <div>
                      <strong>{c.name}</strong> ({c.relationship || 'Emergency'})
                      <div style={{ color: '#2563eb', fontSize: 13 }}>{c.phone}</div>
                    </div>
                  </div>
                ))
              ) : (
                <p style={{ color: '#6b7280', fontSize: 13 }}>No emergency contacts added yet.</p>
              )}
            </div>

            <div className={styles.detailCard}>
              <div className={styles.detailCardTitle}>Employee Documents</div>
              {privateHr?.documentLinks?.length ? (
                privateHr.documentLinks.map((d, i) => (
                  <div key={i} className={styles.detailRow}>
                    <a href={d.fileUrl} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                      📄 {d.title} ({d.fileType})
                    </a>
                  </div>
                ))
              ) : (
                <p style={{ color: '#6b7280', fontSize: 13 }}>No contracts or identity documents attached.</p>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Timeline & Audit History */}
        {activeTab === 'history' && (
          <Card title="Staff Modification Timeline">
            {loadingHistory ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <Spinner />
                <p style={{ marginTop: 8, color: '#6b7280' }}>Loading timeline events...</p>
              </div>
            ) : history.length === 0 ? (
              <p style={{ color: '#6b7280', padding: 20 }}>No timeline history recorded yet.</p>
            ) : (
              <div className={styles.timeline} style={{ padding: 20 }}>
                {history.map((h) => (
                  <div key={h._id} className={styles.timelineItem}>
                    <div className={styles.timelineDot} />
                    <div className={styles.timelineContent}>
                      <div className={styles.timelineAction}>
                        Action: <strong style={{ textTransform: 'uppercase' }}>{h.action.replace('_', ' ')}</strong>
                      </div>
                      <div className={styles.timelineDate}>
                        {new Date(h.createdAt).toLocaleString()} · By {h.changedBy?.name || 'Administrator'}
                      </div>
                      {h.reason && <div className={styles.timelineReason}>&quot;{h.reason}&quot;</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Revise Salary Modal */}
        {isSalaryModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Revise Base Salary</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsSalaryModalOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSalarySubmit}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Field label="New Base Monthly Salary (LKR)" required>
                    <input
                      type="number"
                      required
                      min="0"
                      value={salaryForm.baseSalaryLKR}
                      onChange={(e) => setSalaryForm({ ...salaryForm, baseSalaryLKR: e.target.value })}
                    />
                  </Field>

                  <Field label="Effective From Date" required>
                    <input
                      type="date"
                      required
                      value={salaryForm.effectiveSalaryDate}
                      onChange={(e) => setSalaryForm({ ...salaryForm, effectiveSalaryDate: e.target.value })}
                    />
                  </Field>

                  <Field label="Revision Reason" required>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Annual increment, promotion, market adjustment"
                      value={salaryForm.salaryReason}
                      onChange={(e) => setSalaryForm({ ...salaryForm, salaryReason: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsSalaryModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save Salary Revision</Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Transfer Branch Modal */}
        {isBranchModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Reassign Primary Branch</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsBranchModalOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleBranchSubmit}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Field label="New Primary Branch" required as="select">
                    <select
                      required
                      value={branchForm.branchId}
                      onChange={(e) => setBranchForm({ ...branchForm, branchId: e.target.value })}
                    >
                      <option value="">Select Branch...</option>
                      {branches.map((b) => (
                        <option key={b._id} value={b._id}>{b.name}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Transfer Reason">
                    <input
                      type="text"
                      placeholder="e.g. Operational requirement, staff relocation"
                      value={branchForm.branchReason}
                      onChange={(e) => setBranchForm({ ...branchForm, branchReason: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsBranchModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Transfer Staff</Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Set POS PIN Modal */}
        {isPinModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Configure 4-6 Digit POS Security PIN</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsPinModalOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handlePinSubmit}>
                <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 16 }}>
                  This PIN enables fast cashier switching and terminal unlock at the POS counter without requiring a full password login. PINs are salted with server pepper and hashed via bcrypt.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <Field label="Enter 4-6 Digit PIN" required>
                    <input
                      type="password"
                      required
                      pattern="\d{4,6}"
                      maxLength={6}
                      placeholder="••••"
                      value={pinForm.pin}
                      onChange={(e) => setPinForm({ ...pinForm, pin: e.target.value })}
                    />
                  </Field>

                  <Field label="Confirm PIN" required>
                    <input
                      type="password"
                      required
                      pattern="\d{4,6}"
                      maxLength={6}
                      placeholder="••••"
                      value={pinForm.confirmPin}
                      onChange={(e) => setPinForm({ ...pinForm, confirmPin: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsPinModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save POS PIN</Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Private HR Modal */}
        {isEditPrivateHrOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Edit Banking & Private HR Data</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsEditPrivateHrOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handlePrivateHrSubmit}>
                <div className={styles.formGrid}>
                  <Field label="Bank Name">
                    <input
                      type="text"
                      value={privateHrForm.bankName}
                      onChange={(e) => setPrivateHrForm({ ...privateHrForm, bankName: e.target.value })}
                    />
                  </Field>

                  <Field label="Branch Name">
                    <input
                      type="text"
                      value={privateHrForm.branchName}
                      onChange={(e) => setPrivateHrForm({ ...privateHrForm, branchName: e.target.value })}
                    />
                  </Field>

                  <Field label="Account Holder Name">
                    <input
                      type="text"
                      value={privateHrForm.accountHolderName}
                      onChange={(e) => setPrivateHrForm({ ...privateHrForm, accountHolderName: e.target.value })}
                    />
                  </Field>

                  <Field label="Bank Account Number">
                    <input
                      type="text"
                      value={privateHrForm.accountNumber}
                      onChange={(e) => setPrivateHrForm({ ...privateHrForm, accountNumber: e.target.value })}
                    />
                  </Field>

                  <Field label="SWIFT Code">
                    <input
                      type="text"
                      value={privateHrForm.swiftCode}
                      onChange={(e) => setPrivateHrForm({ ...privateHrForm, swiftCode: e.target.value })}
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsEditPrivateHrOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Save & Encrypt</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
