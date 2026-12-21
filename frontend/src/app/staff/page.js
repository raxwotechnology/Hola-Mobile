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
import { listStaff, createStaff, deactivateStaff, activateStaff, authFetch, getHrOverview } from '../../lib/api';
import styles from './staff.module.css';

export default function StaffDirectoryPage() {
  const [staffList, setStaffList] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('');

  // Modals & Meta options
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);

  // Form state
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    roleId: '',
    branchId: '',
    department: 'Sales',
    designation: '',
    nic: '',
    baseSalaryLKR: '50000',
    employmentStatus: 'probation',
    bankName: '',
    accountNumber: '',
    emergencyName: '',
    emergencyPhone: '',
  });

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      setIsAccessDenied(false);

      const query = {};
      if (search) query.search = search;
      if (department) query.department = department;
      if (status) query.status = status;
      if (isActiveFilter) query.isActive = isActiveFilter;

      const [res, ovr] = await Promise.all([
        listStaff(query),
        getHrOverview().catch(() => null),
      ]);
      setStaffList(res.items || []);
      if (ovr?.data) setOverview(ovr.data);
    } catch (err) {
      if (err.status === 403 || err.code === 'FORBIDDEN') {
        setIsAccessDenied(true);
      } else {
        setError(err.message || 'Failed to load staff directory');
      }
    }
  };

  useEffect(() => {
    let ignore = false;
    const fetchStaff = async () => {
      try {
        const query = {};
        if (department) query.department = department;
        if (status) query.status = status;
        if (isActiveFilter) query.isActive = isActiveFilter;

        const res = await listStaff(query);
        if (!ignore) {
          setStaffList(res.items || []);
          setLoading(false);
        }
      } catch (err) {
        if (!ignore) {
          if (err.status === 403 || err.code === 'FORBIDDEN') {
            setIsAccessDenied(true);
          } else {
            setError(err.message || 'Failed to load staff directory');
          }
          setLoading(false);
        }
      }
    };
    fetchStaff();
    return () => { ignore = true; };
  }, []);

  useEffect(() => {
    authFetch('/roles')
      .then((res) => setRoles(res.data || []))
      .catch(() => {});
    authFetch('/branches')
      .then((res) => setBranches(res.data || []))
      .catch(() => {});
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadData();
  };

  const handleCreateStaff = async (e) => {
    try {
      setLoading(true);
      setError('');

      var baseSalaryCents = Math.round(Number(form.baseSalaryLKR || 0) * 100);
      const payload = {
        name: form.name,
        email: form.email,
        phone: form.phone,
        roleId: form.roleId,
        branchId: form.branchId,
        department: form.department,
        designation: form.designation,
        nic: form.nic,
        baseSalaryCents,
        employmentStatus: form.employmentStatus,
        bankDetails: form.bankName || form.accountNumber ? {
          bankName: form.bankName,
          accountNumber: form.accountNumber,
        } : undefined,
        emergencyContacts: form.emergencyName && form.emergencyPhone ? [
          { name: form.emergencyName, phone: form.emergencyPhone, relationship: 'Contact' }
        ] : [],
      };

      await createStaff(payload);
      setSuccess('Staff member created successfully!');
      setIsAddModalOpen(false);
      setForm({
        name: '', email: '', phone: '', roleId: '', branchId: '',
        department: 'Sales', designation: '', nic: '', baseSalaryLKR: '50000',
        employmentStatus: 'probation', bankName: '', accountNumber: '',
        emergencyName: '', emergencyPhone: '',
      });
      loadData();
    } catch (err) {
      setError(err.message || 'Failed to create staff member');
    }
  };

  const handleToggleActive = async (member) => {
    const isCurrentlyActive = member.userId?.isActive;
    const confirmMsg = isCurrentlyActive
      ? `Are you sure you want to deactivate ${member.userId?.name}? They will be blocked from signing in immediately.`
      : `Re-activate ${member.userId?.name}?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      setLoading(true);
      if (isCurrentlyActive) {
        await deactivateStaff(member._id, 'Deactivated by administrator');
        setSuccess(`${member.userId?.name} deactivated successfully.`);
      } else {
        await activateStaff(member._id);
        setSuccess(`${member.userId?.name} activated successfully.`);
      }
      loadData();
    } catch (err) {
      setError(err.message || 'Operation failed');
    } finally {
      setLoading(false);
    }
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader chip="Staff & HR">
          <Link href="/">Back to Dashboard</Link>
        </AppHeader>
        <main className={styles.main}>
          <AccessDenied
            actionName="view the Staff Directory"
            requiredRole="Store Owner, Manager, or granted HR permissions"
          />
        </main>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppHeader chip="Staff & HR">
        <Link href="/">← Dashboard</Link>
      </AppHeader>

      <main className={styles.main}>
        <div className={styles.topBar}>
          <div>
            <h1 className={styles.headerTitle}>Staff & Team Directory</h1>
            <p className={styles.headerSub}>
              Manage employee profiles, effective salaries, branch assignments, and security
            </p>
          </div>
          <Button onClick={() => setIsAddModalOpen(true)}>+ Add Staff Member</Button>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        {/* Unified HR & Payroll Overview Dashboard (R96) */}
        {overview && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 20 }}>
            <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 8, border: '1px solid var(--border)' }}>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>Active Headcount</span>
              <h3 style={{ margin: '6px 0 2px', fontSize: 24 }}>{overview.headcount?.totalActive || 0}</h3>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>
                {Object.entries(overview.headcount?.byDepartment || {}).map(([d, c]) => `${d}: ${c}`).join(' · ') || 'No departments'}
              </span>
            </div>

            <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 8, border: '1px solid var(--border)' }}>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>Today&apos;s Attendance</span>
              <h3 style={{ margin: '6px 0 2px', fontSize: 24, color: 'var(--success, #22c55e)' }}>
                {overview.todayAttendance?.presentCount || 0} Present
              </h3>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>
                {overview.todayAttendance?.openSessionsCount || 0} Clocked In · {overview.todayAttendance?.onLeaveCount || 0} On Leave
              </span>
            </div>

            <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 8, border: '1px solid var(--border)' }}>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>Pending Approvals</span>
              <h3 style={{ margin: '6px 0 2px', fontSize: 24, color: overview.pendingApprovals?.totalPending > 0 ? 'var(--warning, #eab308)' : 'inherit' }}>
                {overview.pendingApprovals?.totalPending || 0} Items
              </h3>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>
                {overview.pendingApprovals?.pendingLeaves || 0} Leaves · {overview.pendingApprovals?.pendingAdvances || 0} Advances · {overview.pendingApprovals?.draftPayrollRuns || 0} Payroll
              </span>
            </div>

            <div style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 8, border: '1px solid var(--border)' }}>
              <span style={{ fontSize: 12, color: 'var(--secondary)' }}>Latest Payroll ({overview.payrollSnapshot?.period || 'N/A'})</span>
              <h3 style={{ margin: '6px 0 2px', fontSize: 22 }}>
                Rs. {((overview.payrollSnapshot?.netPayCents || 0) / 100).toLocaleString('en-LK', { minimumFractionDigits: 2 })}
              </h3>
              <span style={{ fontSize: 12, color: 'var(--secondary)', textTransform: 'uppercase' }}>
                Status: {overview.payrollSnapshot?.status || 'No Run'}
              </span>
            </div>
          </div>
        )}

        {/* Toolbar & Filters */}
        <div className={styles.toolbar}>
          <form className={styles.searchGroup} onSubmit={handleSearchSubmit}>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search by name, email, phone, or NIC..."
              value={search}
              onChange={(e) => setsearch(e.target.value)}
            />
            <Button type="submit" variant="secondary">Search</Button>
          </form>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select
              className={styles.selectInput}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">All Departments</option>
              <option value="Sales">Sales</option>
              <option value="Repairs">Repairs</option>
              <option value="Warehouse">Warehouse</option>
              <option value="Delivery">Delivery</option>
              <option value="Finance">Finance</option>
              <option value="Administration">Administration</option>
              <option value="Management">Management</option>
            </select>

            <select
              className={styles.selectInput}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All Employment Status</option>
              <option value="probation">Probation</option>
              <option value="confirmed">Confirmed</option>
              <option value="contract">Contract</option>
              <option value="resigned">Resigned</option>
              <option value="terminated">Terminated</option>
            </select>

            <select
              className={styles.selectInput}
              value={isActiveFilter}
              onChange={(e) => setIsActiveFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Active Users</option>
              <option value="false">Inactive Users</option>
            </select>
          </div>
        </div>

        {/* Staff Table */}
        <Card>
          {loading && staffList.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center' }}>
              <Spinner />
              <p style={{ marginTop: 10, color: '#6b7280' }}>Loading staff members...</p>
            </div>
          ) : staffList.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#6b7280' }}>
              <h3>No staff members found</h3>
              <p style={{ marginTop: 8 }}>Try adjusting your search filters or add a new team member.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.staffTable}>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role & Department</th>
                    <th>Primary Branch</th>
                    <th>NIC</th>
                    <th>Base Salary</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((m) => {
                    const isActive = m.userId?.isActive;
                    const salaryFormatted = (Number(m.baseSalaryCents || 0) / 100).toLocaleString('en-LK', {
                      style: 'currency',
                      currency: 'LKR',
                    });

                    return (
                      <tr key={m._id}>
                        <td>
                          <div className={styles.staffMember}>
                            <div className={styles.avatar}>
                              {m.userId?.name?.[0]?.toUpperCase() || '?'}
                            </div>
                            <div>
                              <div className={styles.staffName}>{m.userId?.name || 'Unknown'}</div>
                              <div className={styles.staffEmail}>{m.userId?.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div><strong>{m.userId?.roleId?.name || 'Staff'}</strong></div>
                          <div style={{ fontSize: 12, color: '#6b7280' }}>{m.department} · {m.designation || 'Specialist'}</div>
                        </td>
                        <td>{m.primaryBranch?.name || 'Unassigned'}</td>
                        <td style={{ fontFamily: 'monospace' }}>{m.nic}</td>
                        <td style={{ fontWeight: 600 }}>{salaryFormatted}</td>
                        <td>
                          <span
                            className={`${styles.badge} ${
                              isActive ? styles.badgeActive : styles.badgeInactive
                            }`}
                          >
                            {isActive ? 'Active' : 'Inactive'}
                          </span>
                          <span
                            className={`${styles.badge} ${styles.badgeProbation}`}
                            style={{ marginLeft: 6 }}
                          >
                            {m.employmentStatus}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className={styles.actions} style={{ justifyContent: 'flex-end' }}>
                            <Link href={`/staff/${m._id}`}>
                              <Button variant="secondary" style={{ padding: '6px 12px', fontSize: 13 }}>
                                View Profile
                              </Button>
                            </Link>
                            <Button
                              variant={isActive ? 'danger' : 'secondary'}
                              style={{ padding: '6px 12px', fontSize: 13 }}
                              onClick={handleToggleActive(m)}
                            >
                              {isActive ? 'Deactivate' : 'Activate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Add Staff Modal */}
        {isAddModalOpen && (
          <div className={styles.modalOverlay}>
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <h3 className={styles.modalTitle}>Add New Staff Member</h3>
                <button
                  style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}
                  onClick={() => setIsAddModalOpen(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleCreateStaff}>
                <div className={styles.formGrid}>
                  <Field label="Full Name" required>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g. Sunil Perera"
                    />
                  </Field>

                  <Field label="Work Email" required>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="e.g. sunil@shop.lk"
                    />
                  </Field>

                  <Field label="Mobile Phone">
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="e.g. +94771234567"
                    />
                  </Field>

                  <Field label="NIC (National Identity Card)" required>
                    <input
                      type="text"
                      required
                      value={form.nic}
                      onChange={(e) => setForm({ ...form, nic: e.target.value })}
                      placeholder="e.g. 199012345678"
                    />
                  </Field>

                  <Field label="Assigned Role" required as="select">
                    <select
                      required
                      value={form.roleId}
                      onChange={(e) => setForm({ ...form, roleId: e.target.value })}
                    >
                      <option value="">Select a Role...</option>
                      {roles.map((r) => (
                        <option key={r._id} value={r._id}>{r.name}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Primary Branch" required as="select">
                    <select
                      required
                      value={form.branchId}
                      onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    >
                      <option value="">Select Primary Branch...</option>
                      {branches.map((b) => (
                        <option key={b._id} value={b._id}>{b.name}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Department" required as="select">
                    <select
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                    >
                      <option value="Sales">Sales</option>
                      <option value="Repairs">Repairs</option>
                      <option value="Warehouse">Warehouse</option>
                      <option value="Delivery">Delivery</option>
                      <option value="Finance">Finance</option>
                      <option value="Administration">Administration</option>
                      <option value="Management">Management</option>
                    </select>
                  </Field>

                  <Field label="Job Designation">
                    <input
                      type="text"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      placeholder="e.g. Senior Technician"
                    />
                  </Field>

                  <Field label="Monthly Base Salary (LKR)" required>
                    <input
                      type="number"
                      required
                      min="0"
                      value={form.baseSalaryLKR}
                      onChange={(e) => setForm({ ...form, baseSalaryLKR: e.target.value })}
                    />
                  </Field>

                  <Field label="Employment Status" as="select">
                    <select
                      value={form.employmentStatus}
                      onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}
                    >
                      <option value="probation">Probation</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="contract">Contract</option>
                    </select>
                  </Field>

                  <div className={styles.fullCol} style={{ borderTop: '1px solid #e5e7eb', paddingTop: 16, marginTop: 8 }}>
                    <h4 style={{ margin: '0 0 12px', fontSize: 15 }}>Private HR Information (Encrypted)</h4>
                  </div>

                  <Field label="Bank Name">
                    <input
                      type="text"
                      value={form.bankName}
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      placeholder="e.g. Commercial Bank"
                    />
                  </Field>

                  <Field label="Bank Account Number">
                    <input
                      type="text"
                      value={form.accountNumber}
                      onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                      placeholder="e.g. 800123456789"
                    />
                  </Field>

                  <Field label="Emergency Contact Name">
                    <input
                      type="text"
                      value={form.emergencyName}
                      onChange={(e) => setForm({ ...form, emergencyName: e.target.value })}
                      placeholder="e.g. Kamala Perera"
                    />
                  </Field>

                  <Field label="Emergency Contact Phone">
                    <input
                      type="tel"
                      value={form.emergencyPhone}
                      onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                      placeholder="e.g. +94779876543"
                    />
                  </Field>
                </div>

                <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                  <Button variant="secondary" type="button" onClick={() => setIsAddModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Create Staff Member</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
