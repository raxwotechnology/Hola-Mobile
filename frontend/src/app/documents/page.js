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
  listDocumentTemplates,
  createDocumentTemplate,
  issueDocument,
  listIssuedDocuments,
  listStaff,
} from '../../lib/api';
import styles from '../staff/staff.module.css';

const DEFAULT_APPOINTMENT_TEMPLATE = `<div style="font-family: Arial, sans-serif; padding: 24px; line-height: 1.6; color: #111;">
  <div style="text-align: center; border-bottom: 2px solid #333; padding-bottom: 12px; margin-bottom: 20px;">
    <h2 style="margin: 0; text-transform: uppercase;">{{shop_name}}</h2>
    <p style="margin: 4px 0; color: #666;">Official Letter of Appointment</p>
  </div>
  <p><strong>Date:</strong> {{issue_date}}</p>
  <p><strong>To:</strong> {{staff_name}} (NIC: {{nic}})</p>
  <p>Dear {{staff_name}},</p>
  <p>We are pleased to appoint you to the position of <strong>{{designation}}</strong> in the <strong>{{department}}</strong> department at our <strong>{{branch_name}}</strong> branch, effective from {{date_of_joining}}.</p>
  <p>Your remuneration will be a basic monthly salary of <strong>{{base_salary}}</strong>, payable monthly into your nominated bank account ({{bank_name}}: {{bank_account}}).</p>
  <p>Please review and sign a copy of this appointment letter to signify your acceptance of the terms.</p>
  <div style="margin-top: 40px; display: flex; justify-content: space-between;">
    <div>__________________________<br>Authorized Signatory<br>{{shop_name}}</div>
    <div>__________________________<br>Employee Acceptance<br>{{staff_name}}</div>
  </div>
</div>`;

export default function DocumentsPage() {
  const [templates, setTemplates] = useState([]);
  const [issuedDocs, setIssuedDocs] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const [activeTab, setActiveTab] = useState('templates');

  // Modals
  const [isCreateTemplateOpen, setIsCreateTemplateOpen] = useState(false);
  const [templateForm, setTemplateForm] = useState({
    name: 'Standard Appointment Letter',
    category: 'appointment',
    bodyHtml: DEFAULT_APPOINTMENT_TEMPLATE,
  });

  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [issueForm, setIssueForm] = useState({
    templateId: '',
    staffId: '',
    customTitle: '',
  });

  const [selectedSnapshot, setSelectedSnapshot] = useState(null);

  useEffect(() => {
    let ignore = false;
    const fetchPromise = activeTab === 'templates'
      ? Promise.all([listDocumentTemplates(), listStaff({ limit: 100 })])
      : listIssuedDocuments();

    fetchPromise
      .then((res) => {
        if (ignore) return;
        if (activeTab === 'templates') {
          setTemplates(res[0].data || []);
          setStaffList(res[1].items || []);
        } else {
          setIssuedDocs(res.data || []);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        if (err.status === 403) {
          setIsAccessDenied(true);
        } else {
          setError(err.message || 'Failed to load document records');
        }
        setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  const loadCurrentTab = async () => {
    try {
      setLoading(true);
      setError('');
      if (activeTab === 'templates') {
        const [tRes, sRes] = Promise.all([
          listDocumentTemplates(),
          listStaff({ limit: 100 }),
        ]);
        setTemplatestRes.data;
        setStaffList(sRes.items || []);
      } else {
        const res = await listIssuedDocuments();
        setIssuedDocs(res.data || []);
      }
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to refresh data');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    try {
      setError('');
      await createDocumentTemplate(templateForm);
      setSuccess('Document template created successfully');
      setIsCreateTemplateOpen(false);
      await loadCurrentTab();
    } catch (err) {
      seterror(err.message || 'Failed to create template');
    }
  };

  const handleIssueDocument = async (e) => {
    e.preventDefault();
    try {
      setError('');
      const res = await issueDocument(issueForm);
      setSuccess('Document issued successfully');
      setIsIssueModalOpen(false);
      setSelectedSnapshot(res.data);
      if (activeTab === 'issued') {
        await loadCurrentTab();
      } else {
        setActiveTab('issued');
      }
    } catch (err) {
      setError(err.message || 'Failed to issue document');
    }
  };

  const openIssueModal = (templateId) => {
    setIssueForm({
      templateId: templateId || (templates[0]?._id || ''),
      staffId: staffList[0]._id || '',
      customTitle: '',
    });
    setIsIssueModalOpen(true);
  };

  if (isAccessDenied) {
    return (
      <div className={styles.container}>
        <AppHeader title="HR Document Management" subtitle="Access Denied" />
        <AccessDenied
          resource="Document Templates & Issued Records"
          action="view"
          message="You do not have permission to view or manage HR document templates. Contact your administrator."
        />
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="HR Document Templates & Issuance"
        subtitle="Manage standardized letter templates, merge fields, and immutable issued employee documents"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/" className={styles.backLink}>
              ← Dashboard
            </Link>
            <Button variant="secondary" onClick={() => openIssueModal()}>
              Issue Document
            </Button>
            <Button variant="primary" onClick={() => setIsCreateTemplateOpen(true)}>
              + Create Template
            </Button>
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
          className={`${styles.tabBtn} ${activeTab === 'templates' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('templates')}
        >
          Letter Templates ({templates.length})
        </button>
        <button
          className={`${styles.tabBtn} ${activeTab === 'issued' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('issued')}
        >
          Issued Documents ({issuedDocs.length})
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <Spinner size="lg" />
          <p style={{ marginTop: 12, color: 'var(--secondary)' }}>Loading document records...</p>
        </div>
      ) : activeTab === 'templates' ? (
        <Card title="Available Document Templates (R20)">
          {templates.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--secondary)' }}>
              <p>No document templates configured yet.</p>
              <Button variant="primary" onClick={() => setIsCreateTemplateOpen(true)} style={{ marginTop: 12 }}>
                Create Appointment Template
              </Button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Template Name</th>
                    <th>Category</th>
                    <th>Private Fields</th>
                    <th>Created</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {templates.map((tpl) => (
                    <tr key={tpl._id}>
                      <td><strong>{tpl.name}</strong></td>
                      <td>{tpl.category.toUpperCase()}</td>
                      <td>
                        {tpl.hasPrivateFields ? (
                          <span style={{ color: 'var(--warning, #eab308)', fontSize: 12, fontWeight: 'bold' }}>
                            🔒 Requires Private HR Grant
                          </span>
                        ) : (
                          <span style={{ color: 'var(--secondary)', fontSize: 12 }}>Standard Public</span>
                        )}
                      </td>
                      <td>{new Date(tpl.createdAt).toLocaleDateString()}</td>
                      <td>
                        <span className={`${styles.statusBadge} ${tpl.isActive ? styles.confirmed : styles.inactive}`}>
                          {tpl.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </td>
                      <td>
                        <Button variant="secondary" size="sm" onClick={() => openIssueModal(tpl._id)}>
                          Issue to Staff →
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card title="Issued Document Snapshots (R21)">
          {issuedDocs.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--secondary)' }}>
              <p>No documents have been issued to staff yet.</p>
              <Button variant="primary" onClick={() => openIssueModal()} style={{ marginTop: 12 }}>
                Issue First Document
              </Button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Document Title</th>
                    <th>Template</th>
                    <th>Issued By</th>
                    <th>Date Issued</th>
                    <th>Private Fields</th>
                    <th>Snapshot</th>
                  </tr>
                </thead>
                <tbody>
                  {issuedDocs.map((doc) => (
                    <tr key={doc._id}>
                      <td><strong>{doc.title}</strong></td>
                      <td>{doc.templateName}</td>
                      <td>{doc.issuedBy.name || 'Manager'}</td>
                      <td>{new Date(doc.issuedAt).toLocaleDateString()}</td>
                      <td>
                        {doc.privateFieldsIncluded ? (
                          <span style={{ color: 'var(--success, #22c55e)', fontSize: 12 }}>Included</span>
                        ) : (
                          <span style={{ color: 'var(--secondary)', fontSize: 12 }}>Masked / None</span>
                        )}
                      </td>
                      <td>
                        <Button variant="secondary" size="sm" onClick={() => setSelectedSnapshot(doc)}>
                          View Snapshot 📄
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Create Template Modal */}
      {isCreateTemplateOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 680 }}>
            <h3>Create Letter Template (R20)</h3>
            <p style={{ color: 'var(--secondary)', fontSize: 13, marginTop: 4 }}>
              Templates use Mustache placeholders (e.g. <code>{'{{staff_name}}'}</code>, <code>{'{{base_salary}}'}</code>). Executable scripts and unsafe tags are automatically sanitized.
            </p>
            <form onSubmit={handleCreateTemplate} style={{ marginTop: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field label="Template Name">
                  <input
                    type="text"
                    className={styles.input}
                    value={templateForm.name}
                    onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                    required
                  />
                </Field>
                <Field label="Category">
                  <select
                    className={styles.input}
                    value={templateForm.category}
                    onChange={(e) => setTemplateForm({ ...templateForm, category: e.target.value })}
                  >
                    <option value="appointment">Appointment Letter</option>
                    <option value="salary_revision">Salary Revision</option>
                    <option value="contract">Employment Contract</option>
                    <option value="warning">Disciplinary Warning</option>
                    <option value="experience">Experience Certificate</option>
                    <option value="general">General</option>
                  </select>
                </Field>
              </div>

              <div style={{ marginTop: 12, padding: 10, background: 'var(--bg-card)', borderRadius: 6, fontSize: 12 }}>
                <strong>Available Merge Fields:</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {['staff_name', 'email', 'phone', 'designation', 'department', 'base_salary', 'date_of_joining', 'branch_name', 'shop_name', 'issue_date', 'nic (private)', 'bank_account (private)'].map((p) => (
                    <span key={p} style={{ background: 'var(--border)', padding: '2px 6px', borderRadius: 4, fontFamily: 'monospace' }}>
                      {'{{' + p.split(' ')[0] + '}}'}
                    </span>
                  ))}
                </div>
              </div>

              <Field label="HTML Template Body" style={{ marginTop: 12 }}>
                <textarea
                  className={styles.input}
                  rows={10}
                  value={templateForm.bodyHtml}
                  onChange={(e) => setTemplateForm({ ...templateForm, bodyHtml: e.target.value })}
                  required
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                />
              </Field>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <Button variant="secondary" onClick={() => setIsCreateTemplateOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Save Template
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Document Modal */}
      {isIssueModalOpen && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 480 }}>
            <h3>Issue Document to Staff (R21)</h3>
            <p style={{ color: 'var(--secondary)', fontSize: 13, marginTop: 4 }}>
              Merges employee details and creates a permanent, immutable record.
            </p>
            <form onSubmit={handleIssueDocument} style={{ marginTop: 16 }}>
              <Field label="Select Template">
                <select
                  className={styles.input}
                  value={issueForm.templateId}
                  onChange={(e) => setIssueForm({ ...issueForm, templateId: e.target.value })}
                  required
                >
                  <option value="">-- Choose Template --</option>
                  {templates.map((tpl) => (
                    <option key={tpl._id} value={tpl._id}>
                      {tpl.name} ({tpl.category})
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Select Staff Member">
                <select
                  className={styles.input}
                  value={issueForm.staffId}
                  onChange={(e) => setIssueForm({ ...issueForm, staffId: e.target.value })}
                  required
                >
                  <option value="">-- Choose Staff Member --</option>
                  {staffList.map((st) => (
                    <option key={st._id} value={st._id}>
                      {st.name} - {st.designation || 'Staff'} ({st.department})
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Custom Title (Optional)">
                <input
                  type="text"
                  className={styles.input}
                  value={issueForm.customTitle}
                  onChange={(e) => setIssueForm({ ...issueForm, customTitle: e.target.value })}
                  placeholder="e.g. Appointment Letter - Kasun Perera"
                />
              </Field>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
                <Button variant="secondary" onClick={() => setIsIssueModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Generate & Issue
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Snapshot Viewer Modal */}
      {selectedSnapshot && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ maxWidth: 740, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0 }}>{selectedSnapshot.title}</h3>
                <span style={{ fontSize: 12, color: 'var(--secondary)' }}>
                  Issued on {new Date(selectedSnapshot.issuedAt).toLocaleDateString()} · Snapshot ID: {selectedSnapshot._id}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="secondary" size="sm" onClick={() => window.print()}>
                  Print 🖨️
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setSelectedSnapshot(null)}>
                  ✕ Close
                </Button>
              </div>
            </div>

            <div
              style={{
                marginTop: 20,
                padding: 24,
                background: '#ffffff',
                color: '#111111',
                borderRadius: 8,
                border: '1px solid #e5e7eb',
                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
              }}
              dangerouslySetInnerHTML={{ __html: selectedSnapshot.snapshotHtml }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
