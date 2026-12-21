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
  listPayrollRuns,
  createPayrollRun,
  getPayrollRunDetails,
  reviewPayrollRun,
  approvePayrollRun,
  postPayrollPayment,
  reversePayrollRun,
  listSalaryAdvances,
  requestSalaryAdvance,
  approveSalaryAdvance,
  rejectSalaryAdvance,
  listCommissionRules,
  createCommissionRule,
  listCommissions,
  listTargets,
  setTarget,
} from '../../lib/api';
import styles from '../staff/staff.module.css';

const formatMoney = (cents = 0) => {
  return 'Rs. ' + ((cents || 0) / 100).toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export default function PayrollPage() {
  const [runs, setRuns] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [rules, setRules] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const [activeTab, setActiveTab] = useState('runs');

  // Modals
  const [isCreateRunOpen, setIsCreateRunOpen] = useState(false);
  const [createRunForm, setCreateRunForm] = useState({
    period: new Date().toISOString().substring(0, 7), // YYYY-MM
    notes: '',
  });

  const [selectedRunDetails, setSelectedRunDetails] = useState(null);
  const [selectedPayslip, setSelectedPayslip] = useState(null);

  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [advanceForm, setAdvanceForm] = useState({
    amountCents: 500000,
    reason: '',
  });

  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    name: '',
    ruleType: 'percent_of_profit',
    ratePercent: 10,
    flatAmountCents: 0,
  });

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      setIsAccessDenied(false);

      if (activeTab === 'runs') {
        const res = listPayrollRuns();
        setRuns(res.data || []);
      } else if (activeTab === 'advances') {
        const res = await listSalaryAdvances();
        setAdvances(res.data || []);
      } else if (activeTab === 'commissions') {
        const [rRes, tRes] = await Promise.all([
          listCommissionRules(),
          listTargets(),
        ]);
        setRules(rRes.data || []);
        setTargets(tRes.data || []);
      }
    } catch (err) {
      if (err.status === 403) {
        setIsAccessDenied(true);
      } else {
        setError(err.message || 'Failed to load payroll data');
      }
    }
  };

  useEffect(() => {
    let ignore = false;
    var fetchPromise = activeTab === 'runs'
      ? listPayrollRuns()
      : activeTab === 'advances'
      ? listSalaryAdvances()
      : Promise.all([listCommissionRules(), listTargets()]);

    fetchPromise
      .then((res) => {
        if (ignore) return;
        if (activeTab === 'runs') {
          setruns(res.data || []);
        } else if (activeTab === 'advances') {
          setAdvances(res.data || []);
        } else {
          setRules(res[0].data || []);
          setTargets(res[1].data || []);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        if (err.status === 403) {
          setIsAccessDenied(true);
        } else {
          setError(err.message || 'Failed to load payroll data');
        }
        setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  // Run actions
  const handleCreateRun = async (e) => {
    e.preventDefault();
    try {
      setError('');
      const res = createPayrollRun(createRunForm);
      setSuccess('Draft payroll run created successfully');
      setIsCreateRunOpen(false);
      await loadData();
      if (res.data?.payrollRun?._id) {
        viewRunDetails(res.data.payrollRun._id);
      }
    } catch (err) {
      setError(err.message || 'Failed to create payroll run');
    }
  };

  const viewRunDetails = async (runId) => {
    try {
      setError('');
      const res = await getPayrollRunDetails(runId);
      console.log('DEBUG', res);
      setSelectedRunDetails(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load run details');
    }
  };

  const handleReviewRun = async (runId) => {
    try {
      await reviewPayrollRun(runId);
      setSuccess('Payroll run moved to review');
      await viewRunDetails(runId);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to review run');
    }
  };

  const handleApproveRun = async (runId) => {
    try {
      await approvePayrollRun(runId);
      setSuccess('Payroll run approved');
      await viewRunDetails(runId);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to approve run');
    }
  };

  const handlePostPayment = async (runId) => {
    if (!confirm('Disburse payment and post financial journal to general ledger?')) return;
    try {
      await postPayrollPayment(runId, { paymentMethod: 'bank' });
      setSuccess('Payroll disbursement posted to ledger successfully');
      await viewRunDetails(runId);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to post payment');
    }
  };

  const handleReverseRun = async (runId) => {
    const reason = prompt('Enter reason for payroll run reversal:');
    if (!reason) return;
    try {
      await reversePayrollRun(runId, { reason });
      setSuccess('Payroll run reversed and void journal recorded');
      await viewRunDetails(runId);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to reverse run');
    }
  };

  // Advances actions
  const handleRequestAdvance = async (e) => {
    e.preventDefault();
    try {
      await requestSalaryAdvance(advanceForm);
      setSuccess('Salary advance requested');
      setIsAdvanceModalOpen(false);
      setAdvanceForm({ amountCents: 500000, reason: '' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to request advance');
    }
  };

  const handleApproveAdvance = async (advId) => {
    try {
      await approveSalaryAdvance(advId);
      setSuccess('Salary advance approved');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to approve advance');
    }
  };

  const handleRejectAdvance = async (advId) => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;
    try {
      await rejectSalaryAdvance(advId, { reason });
      setSuccess('Salary advance rejected');
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to reject advance');
    }
  };

  // Commission Rule actions
  const handleCreateRule = async (e) => {
    try {
      await createCommissionRule(ruleForm);
      setSuccess('Commission rule created successfully');
      setIsRuleModalOpen(false);
      setRuleForm({ name: '', ruleType: 'percent_of_profit', ratePercent: 10, flatAmountCents: 0 });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to create commission rule');
    }
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader title="Payroll Management" subtitle="Access Denied" />
        <AccessDenied
          resource="Payroll & Compensation"
          action="view"
          message="You do not have permission to view payroll records. Contact your shop owner or accountant."
        />
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Payroll & Compensation"
        subtitle="Manage monthly payroll runs, salary advances, payslips, commissions and statutory lines"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/" className={styles.backLink}>
              ← Dashboard
            </Link>
            {activeTab === 'runs' && (
              <Button variant="primary" onClick={() => setIsCreateRunOpen(true)}>
                + Create Draft Run
              </Button>
            )}
            {activeTab === 'advances' && (
              <Button variant="primary" onClick={() => setIsAdvanceModalOpen(true)}>
                + Request Advance
              </Button>
            )}
            {activeTab === 'commissions' && (
              <Button variant="primary" onClick={() => setIsRuleModalOpen(true)}>
                + New Commission Rule
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <Alert variant="danger" onClose={() => setError('')} style={{ marginBottom: 16 }}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert variant="success" onClose={() => setSuccess('')} style={{ marginBottom: 16 }}>
          {success}
        </Alert>
      )}

      {/* Tabs */}
      <div className={styles.tabs} style={{ marginBottom: 20 }}>
        <button
          className={`${styles.tabBtn} ${activeTab === 'runs' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('runs')}
        >
          Payroll Runs
        </button>
        <button
          className={`${styles.tabBtn} ${activeTab === 'advances' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('advances')}
        >
          Salary Advances
        </button>
        <button
          className={`${styles.tabBtn} ${activeTab === 'commissions' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('commissions')}
        >
          Commissions & Targets
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <Spinner size="lg" />
          <p style={{ marginTop: 12, color: 'var(--secondary)' }}>Loading payroll records...</p>
        </div>
      ) : activeTab === 'runs' ? (
        <Card title="Monthly Payroll Runs">
          {runs.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--secondary)' }}>
              <p>No payroll runs found.</p>
              <Button variant="primary" onClick={() => setIsCreateRunOpen(true)} style={{ marginTop: 12 }}>
                Create First Draft Run
              </Button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Status</th>
                    <th>Base Salary</th>
                    <th>Overtime</th>
                    <th>Commission</th>
                    <th>Advances Deducted</th>
                    <th>Net Disbursement</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r._id}>
                      <td><strong>{r.period}</strong></td>
                      <td>
                        <span className={`${styles.statusBadge} ${styles[r.status] || ''}`}>
                          {r.status.toUpperCase()}
                        </span>
                      </td>
                      <td>{formatMoney(r.totals?.baseSalaryCents)}</td>
                      <td>{formatMoney(r.totals?.overtimeCents)}</td>
                      <td>{formatMoney(r.totals?.commissionCents)}</td>
                      <td>{formatMoney(r.totals?.advancesDeductedCents)}</td>
                      <td><strong>{formatMoney(r.totals?.netPayCents)}</strong></td>
                      <td>
                        <Button variant="secondary" size="sm" onClick={() => viewRunDetails(r._id)}>
                          View & Payslips
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : activeTab === 'advances' ? (
        <Card title="Salary Advance Requests">
          {advances.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--secondary)' }}>
              <p>No salary advances found.</p>
              <Button variant="primary" onClick={() => setIsAdvanceModalOpen(true)} style={{ marginTop: 12 }}>
                Request Advance
              </Button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Staff Member</th>
                    <th>Amount</th>
                    <th>Reason</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {advances.map((adv) => (
                    <tr key={adv._id}>
                      <td>{adv.userId?.name || 'Staff'}</td>
                      <td><strong>{formatMoney(adv.amountCents)}</strong></td>
                      <td>{adv.reason}</td>
                      <td>{new Date(adv.createdAt).toLocaleDateString()}</td>
                      <td>
                        <span className={`${styles.statusBadge} ${styles[adv.status] || ''}`}>
                          {adv.status.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        {adv.status === 'pending' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <Button variant="primary" size="sm" onClick={() => handleApproveAdvance(adv._id)}>
                              Approve
                            </Button>
                            <Button variant="danger" size="sm" onClick={() => handleRejectAdvance(adv._id)}>
                              Reject
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <Card title="Commission Rules (R17, R94)">
            {rules.length === 0 ? (
              <p style={{ color: 'var(--secondary)', padding: 16 }}>No active commission rules configured.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Rule Name</th>
                    <th>Type</th>
                    <th>Rate / Amount</th>
                    <th>Effective From</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule) => (
                    <tr key={rule._id}>
                      <td><strong>{rule.name}</strong></td>
                      <td>{rule.ruleType.replace(/_/g, ' ').toUpperCase()}</td>
                      <td>
                        {rule.ruleType === 'percent_of_profit'
                          ? `${rule.ratePercent}% of Profit`
                          : rule.ruleType === 'flat_per_item'
                          ? formatMoney(rule.flatAmountCents) + ' / Item'
                          : 'Tiered Volume'}
                      </td>
                      <td>{new Date(rule.effectiveFrom).toLocaleDateString()}</td>
                      <td>
                        <span className={`${styles.statusBadge} ${rule.isActive ? styles.confirmed : styles.inactive}`}>
                          {rule.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Performance Targets (R19)">
            {targets.length === 0 ? (
              <p style={{ color: 'var(--secondary)', padding: 16 }}>No performance targets set for current period.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Scope</th>
                    <th>Period</th>
                    <th>Target</th>
                    <th>Achieved</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {targets.map((tgt) => (
                    <tr key={tgt._id}>
                      <td><strong>{tgt.title}</strong></td>
                      <td>{tgt.scopeType.toUpperCase()}</td>
                      <td>{tgt.period}</td>
                      <td>
                        {tgt.targetAmountCents > 0 ? formatMoney(tgt.targetAmountCents) : `${tgt.targetUnits} units`}
                      </td>
                      <td>
                        {tgt.achievedAmountCents > 0 ? formatMoney(tgt.achievedAmountCents) : `${tgt.achievedUnits} units`}
                      </td>
                      <td>
                        <span className={`${styles.statusBadge} ${styles[tgt.status] || ''}`}>
                          {tgt.status.toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {/* Create Draft Run Modal */}
      {isCreateRunOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 480 }}>
            <h3>Create Draft Payroll Run</h3>
            <p style={{ color: 'var(--secondary)', fontSize: 13, marginTop: 4 }}>
              Calculates salaries, attendance overtime, unpaid leave deductions, sales commissions, and salary advance recoveries.
            </p>
            <form onSubmit={handleCreateRun} style={{ marginTop: 16 }}>
              <Field label="Payroll Period (YYYY-MM)">
                <input
                  type="month"
                  className={styles.input}
                  value={createRunForm.period}
                  onChange={(e) => setCreateRunForm({ ...createRunForm, period: e.target.value })}
                  required
                />
              </Field>
              <Field label="Notes / Comments">
                <textarea
                  className={styles.input}
                  rows={2}
                  value={createRunForm.notes}
                  onChange={(e) => setCreateRunForm({ ...createRunForm, notes: e.target.value })}
                  placeholder="e.g. October monthly salary cycle"
                />
              </Field>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <Button variant="secondary" onClick={() => setIsCreateRunOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Generate Draft Run
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Run Details & Payslips Drawer Modal */}
      {selectedRunDetails && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 880, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3>Payroll Run: {selectedRunDetails.run?.period}</h3>
                <span className={`${styles.statusBadge} ${styles[selectedRunDetails.run?.status] || ''}`}>
                  STATUS: {selectedRunDetails.run?.status?.toUpperCase()}
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setSelectedRunDetails(null)}>
                ✕ Close
              </Button>
            </div>

            {/* Run Lifecycle Action Controls */}
            <div style={{ display: 'flex', gap: 10, marginTop: 16, padding: 12, background: 'var(--bg-card)', borderRadius: 8 }}>
              {selectedRunDetails.run?.status === 'draft' && (
                <Button variant="primary" onClick={() => handleReviewRun(selectedRunDetails.run._id)}>
                  Submit for Review →
                </Button>
              )}
              {selectedRunDetails.run?.status === 'review' && (
                <Button variant="primary" onClick={() => handleApproveRun(selectedRunDetails.run._id)}>
                  Approve Payroll Run ✓
                </Button>
              )}
              {selectedRunDetails.run?.status === 'approved' && (
                <Button variant="primary" onClick={() => handlePostPayment(selectedRunDetails.run._id)}>
                  Disburse & Post to General Ledger (R93)
                </Button>
              )}
              {(selectedRunDetails.run?.status === 'approved' || selectedRunDetails.run?.status === 'paid') && (
                <Button variant="danger" onClick={() => handleReverseRun(selectedRunDetails.run._id)}>
                  Reverse Payroll Run ⤾
                </Button>
              )}
            </div>

            {/* Totals Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginTop: 16 }}>
              <div className={styles.summaryBox}>
                <span className={styles.summaryLabel}>Base Salary</span>
                <span className={styles.summaryVal}>{formatMoney(selectedRunDetails.run?.totals?.baseSalaryCents)}</span>
              </div>
              <div className={styles.summaryBox}>
                <span className={styles.summaryLabel}>Overtime Pay</span>
                <span className={styles.summaryVal}>{formatMoney(selectedRunDetails.run?.totals?.overtimeCents)}</span>
              </div>
              <div className={styles.summaryBox}>
                <span className={styles.summaryLabel}>Commissions</span>
                <span className={styles.summaryVal}>{formatMoney(selectedRunDetails.run?.totals?.commissionCents)}</span>
              </div>
              <div className={styles.summaryBox}>
                <span className={styles.summaryLabel}>Net Disbursement</span>
                <span className={styles.summaryVal} style={{ color: 'var(--success, #22c55e)' }}>
                  {formatMoney(selectedRunDetails.run?.totals?.netPayCents)}
                </span>
              </div>
            </div>

            {/* Payslips Table */}
            <h4 style={{ marginTop: 24, marginBottom: 8 }}>Staff Itemized Payslips ({selectedRunDetails.payslips?.length || 0})</h4>
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Staff Name</th>
                    <th>Base Salary</th>
                    <th>Overtime</th>
                    <th>Commissions</th>
                    <th>Advances Deducted</th>
                    <th>Net Pay</th>
                    <th>Payslip</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedRunDetails.payslips?.map((ps) => (
                    <tr key={ps._id}>
                      <td><strong>{ps.userId?.name || 'Staff Member'}</strong></td>
                      <td>{formatMoney(ps.baseSalaryCents)}</td>
                      <td>{formatMoney(ps.overtimeCents)}</td>
                      <td>{formatMoney(ps.commissionCents)}</td>
                      <td>{formatMoney(ps.advancesDeductedCents)}</td>
                      <td><strong>{formatMoney(ps.netPayCents)}</strong></td>
                      <td>
                        <Button variant="secondary" size="sm" onClick={() => setSelectedPayslip(ps)}>
                          View Slip 📄
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Itemized Payslip Modal */}
      {selectedPayslip && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 540 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>Payslip: {selectedPayslip.userId?.name}</h3>
                <span style={{ fontSize: 12, color: 'var(--secondary)' }}>Period: {selectedPayslip.period}</span>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setSelectedPayslip(null)}>
                ✕ Close
              </Button>
            </div>

            <div style={{ marginTop: 16 }}>
              <h5 style={{ margin: '8px 0', borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>Earnings</h5>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Basic Salary:</span>
                <span>{formatMoney(selectedPayslip.baseSalaryCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Overtime ({selectedPayslip.overtimeHours || 0} hrs):</span>
                <span>{formatMoney(selectedPayslip.overtimeCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Sales Commissions:</span>
                <span>{formatMoney(selectedPayslip.commissionCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 'bold', marginTop: 4, paddingTop: 4, borderTop: '1px dashed var(--border)' }}>
                <span>Gross Earnings:</span>
                <span>{formatMoney(selectedPayslip.grossCents)}</span>
              </div>

              <h5 style={{ margin: '16px 0 8px', borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>Deductions</h5>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Unpaid Leave ({selectedPayslip.unpaidLeaveDays || 0} days):</span>
                <span>-{formatMoney(selectedPayslip.unpaidLeaveDeductionCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Salary Advance Recovery (R18):</span>
                <span>-{formatMoney(selectedPayslip.advancesDeductedCents)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>EPF Employee (8%):</span>
                <span>-{formatMoney(selectedPayslip.epfEmployeeCents)}</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 'bold', marginTop: 16, padding: 12, background: 'var(--bg-card)', borderRadius: 6 }}>
                <span>Net Pay:</span>
                <span style={{ color: 'var(--success, #22c55e)' }}>{formatMoney(selectedPayslip.netPayCents)}</span>
              </div>

              <div style={{ marginTop: 16, fontSize: 12, color: 'var(--secondary)' }}>
                <span>YTD Earnings: {formatMoney(selectedPayslip.ytd?.grossCents)} | YTD Net: {formatMoney(selectedPayslip.ytd?.netPayCents)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Advance Modal */}
      {isAdvanceModalOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 440 }}>
            <h3>Request Salary Advance</h3>
            <form onSubmit={handleRequestAdvance} style={{ marginTop: 16 }}>
              <Field label="Advance Amount (in Cents, e.g. 1000000 for Rs 10,000)">
                <input
                  type="number"
                  className={styles.input}
                  value={advanceForm.amountCents}
                  onChange={(e) => setAdvanceForm({ ...advanceForm, amountCents: Number(e.target.value) })}
                  min={100}
                  required
                />
              </Field>
              <Field label="Reason for Advance">
                <textarea
                  className={styles.input}
                  rows={2}
                  value={advanceForm.reason}
                  onChange={(e) => setAdvanceForm({ ...advanceForm, reason: e.target.value })}
                  placeholder="e.g. Medical emergency"
                  required
                />
              </Field>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <Button variant="secondary" onClick={() => setIsAdvanceModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Submit Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Commission Rule Modal */}
      {isRuleModalOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 480 }}>
            <h3>Configure Commission Rule</h3>
            <form onSubmit={handleCreateRule} style={{ marginTop: 16 }}>
              <Field label="Rule Name">
                <input
                  type="text"
                  className={styles.input}
                  value={ruleForm.name}
                  onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                  placeholder="e.g. 10% Hardware Profit Share"
                  required
                />
              </Field>
              <Field label="Rule Type">
                <select
                  className={styles.input}
                  value={ruleForm.ruleType}
                  onChange={(e) => setRuleForm({ ...ruleForm, ruleType: e.target.value })}
                >
                  <option value="percent_of_profit">Percentage of Profit</option>
                  <option value="flat_per_item">Flat Amount per Item</option>
                  <option value="tiered_volume">Tiered Volume</option>
                </select>
              </Field>
              {ruleForm.ruleType === 'percent_of_profit' && (
                <Field label="Commission Rate (%)">
                  <input
                    type="number"
                    className={styles.input}
                    value={ruleForm.ratePercent}
                    onChange={(e) => setRuleForm({ ...ruleForm, ratePercent: Number(e.target.value) })}
                    min={0}
                    max={100}
                    required
                  />
                </Field>
              )}
              {ruleForm.ruleType === 'flat_per_item' && (
                <Field label="Flat Amount (Cents, e.g. 50000 for Rs 500)">
                  <input
                    type="number"
                    className={styles.input}
                    value={ruleForm.flatAmountCents}
                    onChange={(e) => setRuleForm({ ...ruleForm, flatAmountCents: Number(e.target.value) })}
                    min={0}
                    required
                  />
                </Field>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <Button variant="secondary" onClick={() => setIsRuleModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Save Rule
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
