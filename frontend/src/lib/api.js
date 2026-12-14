const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

/**
 * Health check: verify backend status & MongoDB connectivity
 */
export async function checkHealth() {
  const res = await fetch(`${API_BASE}/health`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.database?.status || `Health check failed (${res.status})`);
  }
  return res.json();
}

const ACCESS_KEY = 'cellivo_jwt';
const REFRESH_KEY = 'cellivo_refresh';

// "Remember this device" keeps the session in localStorage, otherwise in sessionStorage.
const stores = () => (typeof window === 'undefined' ? [] : [localStorage, sessionStorage]);
const findStore = () => stores().find((s) => s.getItem(REFRESH_KEY)) || null;

export function saveSession({ token, refreshToken }, remember = true) {
  clearSession();
  const store = remember ? localStorage : sessionStorage;
  store.setItem(ACCESS_KEY, token);
  store.setItem(REFRESH_KEY, refreshToken);
}

export function clearSession() {
  for (const s of stores()) {
    s.removeItem(ACCESS_KEY);
    s.removeItem(REFRESH_KEY);
  }
}

export const hasSession = () => !!findStore();

async function post(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Request failed.');
  return data;
}

// Trade the refresh token for a new access token. Several calls at once share one request,
// because the refresh token rotates and can only be used once.
let refreshing = null;
function refreshAccessToken() {
  const store = findStore();
  if (!store) return Promise.reject(new Error('Not logged in'));
  refreshing ??= post('/auth/refresh', { refreshToken: store.getItem(REFRESH_KEY) })
    .then((data) => {
      store.setItem(ACCESS_KEY, data.token);
      store.setItem(REFRESH_KEY, data.refreshToken);
      return data.token;
    })
    .catch((err) => {
      clearSession();
      throw err;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** fetch with the Bearer token; on 401 it refreshes the session once and retries. */
export async function authFetch(path, options = {}) {
  const send = (token) =>
    fetch(`${API_BASE}${path}`, {
      cache: 'no-store',
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: `Bearer ${token}` },
    });
  const store = findStore() || (typeof window !== 'undefined' ? localStorage : null);
  let res = await send(store?.getItem(ACCESS_KEY));
  if (res.status == 401) res = await send(await refreshAccessToken());
  const data = await res.json().catch(() => ({}));
  console.log('DEBUG', data);
  if (!res.ok) {
    var err = new Error(data.message || 'Request failed.');
    err.code = data.code;
    err.data = data.data;
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Log in with email & password. Returns { token, refreshToken, user }; the caller stores it with saveSession. */
export const loginUser = ({ email, password }) => post('/auth/login', { email, password });

/** Register a new shop (owner account). */
export const registerUser = ({ name, shopName, email, password, phone }) =>
  post('/auth/register', { name, shopName, email, password, phone });

export async function logoutUser() {
  try {
    await authFetch('/auth/logout', { method: 'POST' });
  } finally {
    clearSession();
  }
}

/** Current user with role and permissions. */
export const getAuthProfile = () => authFetch('/auth/me');

export const updateAuthProfile = (profileData) =>
  authFetch('/auth/profile', { method: 'PUT', body: JSON.stringify(profileData) });

// ---- sign-up (F-01) and billing (F-02, F-20) ----------------------------------------------------
export const publicPlans = () => fetch(`${API_BASE}/public/plans`, { cache: 'no-store' }).then((r) => r.json()).then((d) => d.data || []);

export const publicContact = (body) => post('/public/contact', body);
export const publicDemo = (body) => post('/public/demo', body);

export const signupStart = (form) => post('/signup/start', form);
export const signupResend = (email) => post('/signup/resend', { email });
export const signupVerify = (email, code) => post('/signup/verify', { email, code });
export const signupCheckCode = (code) => post('/signup/check-code', { code });

export const getBillingSummary = () => authFetch('/billing/summary');
export const getBillingPlans = () => authFetch('/billing/plans');
export const getInvoices = () => authFetch('/billing/invoices');
export const quotePlan = (body) => authFetch('/billing/quote', { method: 'POST', body: JSON.stringify(body) });
export const subscribePlan = (body) => authFetch('/billing/subscribe', { method: 'POST', body: JSON.stringify(body) });
export const cancelSubscription = () => authFetch('/billing/cancel', { method: 'POST' });
export const undoCancel = () => authFetch('/billing/undo-cancel', { method: 'POST' });
export const markNoticesRead = () => authFetch('/billing/notices/read', { method: 'POST' });

/** Download an invoice PDF (needs the Bearer header, so a plain link will not work). */
export async function downloadInvoice(inv) {
  const send = (t) => fetch(`${API_BASE}/billing/invoices/${inv._id}/pdf`, { headers: { Authorization: `Bearer ${t}` } });
  const store = findStore() || localStorage;
  let res = send(store.getItem(ACCESS_KEY));
  if (res.status == 401) res = await send(await refreshAccessToken());
  if (!res.ok) throw new Error('Could not download the invoice.');
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: `${inv.number}.pdf` }).click();
  URL.revokeObjectURL(url);
}

// ---- Customers (F-13) ---------------------------------------------------------------------------
export const getCustomers = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([_, v]) => v !== undefined && v !== ''));
  const qs = new URLSearchParams(clean).toString();
  return authFetch(`/customers${qs ? `?${qs}` : ''}`);
};

export const getCustomer = (id) => authFetch(`/customers/${id}`);

export const createCustomer = (data) =>
  authFetch('/customers', { method: 'POST', body: JSON.stringify(data) });

export const updateCustomer = (id, data) =>
  authFetch(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteCustomer = (id) =>
  authFetch(`/customers/${id}`, { method: 'DELETE' });

export const getCustomerDuplicates = () =>
  authFetch('/customers/duplicates');

export const mergeCustomers = (sourceId, targetId) =>
  authFetch(`/customers/${sourceId}/merge`, { method: 'POST', body: JSON.stringify({ intoId: targetId }) });

export const getCustomerHistory = (id, params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([_, v]) => v !== undefined && v !== ''));
  const qs = new URLSearchParams(clean).toString();
  return authFetch(`/customers/${id}/history${qs ? `?${qs}` : ''}`);
};

export const getLoyaltySettings = () =>
  authFetch('/customers/loyalty-settings');

export const updateLoyaltySettings = (data) =>
  authFetch('/customers/loyalty-settings', { method: 'PUT', body: JSON.stringify(data) });

export async function importCustomersCsv(csvText) {
  const send = (token) =>
    fetch(`${API_BASE}/customers/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/csv',
        Authorization: `Bearer ${token}`,
      },
      body: csvText,
    });
  let res = await send((findStore() || localStorage).getItem(ACCESS_KEY));
  if (res.status === 401) res = await send(await refreshAccessToken());
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'CSV Import failed.');
    err.code = data.code;
    err.data = data.data;
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---- Notifications (F-18 Dev 5) ----------------------------------------------------------------
export const getNotificationTemplates = () => authFetch('/notifications/templates');
export const updateNotificationTemplate = (event, channel, body) =>
  authFetch(`/notifications/templates/${event}/${channel}`, { method: 'PUT', body: JSON.stringify(body) });
export const getNotificationLogs = (query = '') => authFetch(`/notifications/logs${query ? `?${query}` : ''}`);
export const resendNotificationLog = (id) => authFetch(`/notifications/logs/${id}/resend`, { method: 'POST' });
export const getInAppNotifications = (query = '') => authFetch(`/notifications/in-app${query ? `?${query}` : ''}`);
export const markInAppNotificationRead = (id) => authFetch(`/notifications/in-app/${id}/read`, { method: 'PATCH' });
export const markAllInAppNotificationsRead = () => authFetch('/notifications/in-app/read-all', { method: 'POST' });

// ---- Repairs (F-12 Dev 5) ---------------------------------------------------------------------
export const getRepairsBoard = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([_, v]) => v !== undefined && v !== ''));
  const qs = new URLSearchParams(clean).toString();
  return authFetch(`/repairs/board${qs ? `?${qs}` : ''}`);
};

export const getRepairsOverdue = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([_, v]) => v !== undefined && v !== ''));
  const qs = new URLSearchParams(clean).toString();
  return authFetch(`/repairs/overdue${qs ? `?${qs}` : ''}`);
};

export const getRepairs = (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([_, v]) => v !== undefined && v !== ''));
  const qs = new URLSearchParams(clean).toString();
  return authFetch(`/repairs${qs ? `?${qs}` : ''}`);
};

export const getRepairTicket = (id, { revealPasscode = false } = {}) =>
  authFetch(`/repairs/${id}${revealPasscode ? '?revealPasscode=true' : ''}`);

export const createRepairTicket = (data) =>
  authFetch('/repairs', { method: 'POST', body: JSON.stringify(data) });

export const updateRepairTicket = (id, data) =>
  authFetch(`/repairs/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const changeRepairStage = (id, data) =>
  authFetch(`/repairs/${id}/stage`, { method: 'POST', body: JSON.stringify(data) });

export const assignRepairTechnician = (id, technicianId) =>
  authFetch(`/repairs/${id}/assign`, { method: 'POST', body: JSON.stringify({ technicianId }) });

export const recordRepairApproval = (id, data) =>
  authFetch(`/repairs/${id}/approval`, { method: 'POST', body: JSON.stringify(data) });

export const addRepairPart = (id, partData) =>
  authFetch(`/repairs/${id}/parts`, { method: 'POST', body: JSON.stringify(partData) });

export const removeRepairPart = (id, partId) =>
  authFetch(`/repairs/${id}/parts/${partId}`, { method: 'DELETE' });

export const settleRepairInvoice = (id, data) =>
  authFetch(`/repairs/${id}/invoice`, { method: 'POST', body: JSON.stringify(data) });

export const setRepairWarranty = (id, days) =>
  authFetch(`/repairs/${id}/warranty`, { method: 'POST', body: JSON.stringify({ days }) });

export const getRepairJobCard = (id) =>
  authFetch(`/repairs/${id}/jobcard`);

export const getTechniciansWorkload = (branchId = '') =>
  authFetch(`/repairs/technicians/workload${branchId ? `?branchId=${branchId}` : ''}`);

export const getRepairsConfig = () =>
  authFetch('/repairs/config');

export const getBranches = () =>
  authFetch('/branches');

export const searchRepairParts = (ticketId, q = '') =>
  authFetch(`/repairs/parts/search?ticketId=${encodeURIComponent(ticketId)}&q=${encodeURIComponent(q)}`);

export async function getPublicRepairStatus({ token, ticketNo, publicCode, shopCode, phoneLast4 }) {
  const query = new URLSearchParams();
  if (token) query.set('token', token.trim());
  if (ticketNo) query.set('ticketNo', ticketNo.trim());
  if (publicCode) query.set('publicCode', publicCode.trim());
  if (shopCode) query.set('shopCode', shopCode.trim());
  if (phoneLast4) query.set('phoneLast4', phoneLast4.trim());

  const res = await fetch(`${API_BASE}/public/repairs/status?${query.toString()}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.message || 'Unable to find ticket');
    err.status = res.status;
    err.error = body.error;
    throw err;
  }
  return body.data;
}

export async function getDashboardMetrics({ period = 'today', branchId } = {}) {
  const query = new URLSearchParams();
  if (period) query.set('period', period);
  if (branchId) query.set('branchId', branchId);
  const res = await authFetch(`/dashboard?${query.toString()}`);
  console.log('DEBUG', res);
  return res.data;
}

export async function getReportData(type, params = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') query.set(k, v);
  }
  const res = await authFetch(`/reports/${type}?${query.toString()}`);
  return res.data;
}

export async function exportReportCsv(type, params = {}) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') query.set(k, v);
  }
  const store = findStore() || (typeof window !== 'undefined' ? localStorage : null);
  const token = store?.getItem(ACCESS_KEY);
  const res = await fetch(`${API_BASE}/reports/${type}/export?${query.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = res.json().catch(() => ({}));
    throw new Error(err.message || 'Export failed');
  }
  const isTruncated = res.headers.get('x-export-truncated') === 'true';
  const totalCount = res.headers.get('x-export-total') ? parseInt(res.headers.get('x-export-total'), 10) : null;
  const blob = await res.blob();
  blob.isTruncated = isTruncated;
  blob.totalCount = totalCount;
  return blob;
}




// ---- Staff & HR API (Developer 1: Nipun) ---------------------------------------------------
export const listStaff = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/staff?' + q.toString());
};

export const getStaff = (id) => authFetch('/staff/' + id);
export const createStaff = (data) => authFetch('/staff', { method: 'POST', body: JSON.stringify(data) });
export const updateStaff = (id, data) => authFetch('/staff/' + id, { method: 'PUT', body: JSON.stringify(data) });
export const deactivateStaff = (id, reason) => authFetch('/staff/' + id + '/deactivate', { method: 'POST', body: JSON.stringify({ reason }) });
export const activateStaff = (id) => authFetch('/staff/' + id + '/activate', { method: 'POST' });
export const getStaffPrivateHr = (id) => authFetch('/staff/' + id + '/private-hr');
export const updateStaffPrivateHr = (id, data) => authFetch('/staff/' + id + '/private-hr', { method: 'PUT', body: JSON.stringify(data) });
export const getStaffHistory = (id) => authFetch('/staff/' + id + '/history');
export const setStaffPosPin = (userId, pin, confirmPin) => authFetch('/staff/' + userId + '/pos-pin', { method: 'POST', body: JSON.stringify({ pin, confirmPin }) });
export const verifyStaffPosPin = (pin, userId) => authFetch('/staff/verify-pos-pin', { method: 'POST', body: JSON.stringify({ pin, userId }) });

// ---- Attendance & Leaves API (Developer 1: Nipun) ------------------------------------------
export const clockIn = (data) => authFetch('/attendance/clock-in', { method: 'POST', body: JSON.stringify(data) });
export const clockOut = (data) => authFetch('/attendance/clock-out', { method: 'POST', body: JSON.stringify(data) });
export const listAttendance = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/attendance?' + q.toString());
};
export const correctAttendance = (id, data) => authFetch('/attendance/' + id + '/correct', { method: 'PUT', body: JSON.stringify(data) });
export const listAttendancePolicies = () => authFetch('/attendance/policies');
export const createAttendancePolicy = (data) => authFetch('/attendance/policies', { method: 'POST', body: JSON.stringify(data) });

export const getLeaveBalance = (userId, year) => {
  const q = new URLSearchParams();
  if (userId) q.set('userId', userId);
  if (year) q.set('year', year);
  return authFetch('/leaves/balance?' + q.toString());
};
export const applyLeave = (data) => authFetch('/leaves/apply', { method: 'POST', body: JSON.stringify(data) });
export const approveLeave = (id, reason) => authFetch('/leaves/' + id + '/approve', { method: 'POST', body: JSON.stringify({ reason }) });
export const rejectLeave = (id, reason) => authFetch('/leaves/' + id + '/reject', { method: 'POST', body: JSON.stringify({ reason }) });
export const cancelLeave = (id, reason) => authFetch('/leaves/' + id + '/cancel', { method: 'POST', body: JSON.stringify({ reason }) });
export const listLeaves = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/leaves?' + q.toString());
};
export const getTeamLeaveCalendar = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/leaves/calendar?' + q.toString());
};

// ---- Payroll, Advances & Commissions API (Developer 1: Nipun) -----------------
export const listPayrollRuns = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/runs?' + q.toString());
};

export const createPayrollRun = (data) =>
  authFetch('/payroll/runs', { method: 'POST', body: JSON.stringify(data) });

export const getPayrollRunDetails = (id) => authFetch('/payroll/runs/' + id);

export const reviewPayrollRun = (id) =>
  authFetch('/payroll/runs/' + id + '/review', { method: 'POST' });

export const approvePayrollRun = (id) =>
  authFetch('/payroll/runs/' + id + '/approve', { method: 'POST' });

export const postPayrollPayment = (id, data = {}) =>
  authFetch('/payroll/runs/' + id + '/pay', { method: 'POST', body: JSON.stringify(data) });

export const reversePayrollRun = (id, data = {}) =>
  authFetch('/payroll/runs/' + id + '/reverse', { method: 'POST', body: JSON.stringify(data) });

export const listPayslips = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/payslips?' + q.toString());
};

export const getPayslip = (id) => authFetch('/payroll/payslips/' + id);

export const listSalaryAdvances = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/advances?' + q.toString());
};

export const requestSalaryAdvance = (data) =>
  authFetch('/payroll/advances', { method: 'POST', body: JSON.stringify(data) });

export const approveSalaryAdvance = (id) =>
  authFetch('/payroll/advances/' + id + '/approve', { method: 'POST' });

export const rejectSalaryAdvance = (id, data = {}) =>
  authFetch('/payroll/advances/' + id + '/reject', { method: 'POST', body: JSON.stringify(data) });

export const listCommissionRules = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/commission-rules?' + q.toString());
};

export const createCommissionRule = (data) =>
  authFetch('/payroll/commission-rules', { method: 'POST', body: JSON.stringify(data) });

export const listCommissions = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/commissions?' + q.toString());
};

export const listTargets = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/payroll/targets?' + q.toString());
};

export const setTarget = (data) =>
  authFetch('/payroll/targets', { method: 'POST', body: JSON.stringify(data) });

export const updateTargetProgress = (id, data) =>
  authFetch('/payroll/targets/' + id + '/progress', { method: 'PATCH', body: JSON.stringify(data) });

// ---- Document Templates & Issuance API (Developer 1: Nipun) ------------------
export const listDocumentTemplates = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/documents/templates?' + q.toString());
};

export const getDocumentTemplate = (id) => authFetch('/documents/templates/' + id);

export const createDocumentTemplate = (data) =>
  authFetch('/documents/templates', { method: 'POST', body: JSON.stringify(data) });

export const updateDocumentTemplate = (id, data) =>
  authFetch('/documents/templates/' + id, { method: 'PUT', body: JSON.stringify(data) });

export const issueDocument = (data) =>
  authFetch('/documents/issue', { method: 'POST', body: JSON.stringify(data) });

export const listIssuedDocuments = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/documents/issued?' + q.toString());
};

export const getIssuedDocument = (id) => authFetch('/documents/issued/' + id);

export const getHrOverview = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v != undefined && v !== null && v !== '') q.set(k, v);
  }
  return authFetch('/staff/overview?' + q.toString());
};

// ---- Sales, Orders, Delivery & Service (Mohomad: Dev 3) -------------------------
// Orders (R34, R35, R52)
export const listOrders = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/orders?' + q.toString());
};
export const getOrder = (id) => authFetch('/orders/' + id);
export const createOrder = (data) => authFetch('/orders', { method: 'POST', body: JSON.stringify(data) });
export const transitionOrder = (id, status, reason) =>
  authFetch('/orders/' + id + '/status', { method: 'PATCH', body: JSON.stringify({ status, reason }) });
export const invoiceOrder = (id, payments = []) =>
  authFetch('/orders/' + id + '/invoice', { method: 'POST', body: JSON.stringify({ payments }) });

// Delivery (R36)
export const listDeliveryJobs = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/delivery?' + q.toString());
};
export const getDeliveryJob = (id) => authFetch('/delivery/' + id);
export const assignDeliveryDriver = (id, driverId) =>
  authFetch('/delivery/' + id + '/assign', { method: 'PATCH', body: JSON.stringify({ driverId }) });
export const updateDeliveryStatus = (id, data) =>
  authFetch('/delivery/' + id + '/status', { method: 'PATCH', body: JSON.stringify(data) });
export const settleCodPayment = (id, amountCents) =>
  authFetch('/delivery/' + id + '/settle-cod', { method: 'POST', body: JSON.stringify({ amountCents }) });

// Koko BNPL Settlement (R39)
export const listKokoSettlements = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/koko?' + q.toString());
};
export const createKokoBatch = (data) => authFetch('/koko/batch', { method: 'POST', body: JSON.stringify(data) });
export const reconcileKokoDeposit = (id, bankReference) =>
  authFetch('/koko/' + id + '/reconcile', { method: 'POST', body: JSON.stringify({ bankReference }) });
export const undoKokoReconciliation = (id, reason) =>
  authFetch('/koko/' + id + '/undo', { method: 'POST', body: JSON.stringify({ reason }) });

// HP / Installment Agreements (R52, R53)
export const listHpAgreements = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/hp?' + q.toString());
};
export const createHpAgreement = (data) => authFetch('/hp', { method: 'POST', body: JSON.stringify(data) });
export const getHpStatement = (id) => authFetch('/hp/' + id + '/statement');
export const collectHpInstallment = (id, amountCents, paymentReference) =>
  authFetch('/hp/' + id + '/collect', { method: 'POST', body: JSON.stringify({ amountCents, paymentReference }) });

// Warranty & RMA (R41, R42, R43)
export const listWarranties = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v != null && v !== '') q.set(k, v);
  return authFetch('/warranty?' + q.toString());
};
export const registerWarranty = (data) => authFetch('/warranty/register', { method: 'POST', body: JSON.stringify(data) });
export const getPublicWarranty = (imei) => authFetch('/warranty/public/' + encodeURIComponent(imei));
export const listRmaClaims = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/warranty/rma?' + q.toString());
};
export const createRmaClaim = (data) => authFetch('/warranty/rma', { method: 'POST', body: JSON.stringify(data) });
export const inspectRmaClaim = (id, data) =>
  authFetch('/warranty/rma/' + id + '/inspect', { method: 'PATCH', body: JSON.stringify(data) });

// Promotions, Vouchers & Receipt Designer (R64, R65, R66, R95)
export const listVouchers = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/promotions/vouchers?' + q.toString());
};
export const createVoucher = (data) => authFetch('/promotions/vouchers', { method: 'POST', body: JSON.stringify(data) });
export const listPromotions = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/promotions/rules?' + q.toString());
};
export const createPromotion = (data) => authFetch('/promotions/rules', { method: 'POST', body: JSON.stringify(data) });
export const listReceiptTemplates = () => authFetch('/promotions/templates');
export const saveReceiptTemplate = (data) => authFetch('/promotions/templates', { method: 'POST', body: JSON.stringify(data) });

// Reloads & Cashier Shifts (R58-R63)
export const listReloadSheets = (query = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  return authFetch('/reloads/sheets?' + q.toString());
};
export const recordDailyReloadSheet = (data) => authFetch('/reloads/sheets', { method: 'POST', body: JSON.stringify(data) });
export const addReloadTransaction = (data) => authFetch('/reloads/transactions', { method: 'POST', body: JSON.stringify(data) });
export const reverseReloadTransaction = (id, reason) =>
  authFetch('/reloads/transactions/' + id + '/reverse', { method: 'POST', body: JSON.stringify({ reason }) });
export const listDistributorPayments = (branchId) =>
  authFetch('/reloads/distributor-payments' + (branchId ? '?branchId=' + branchId : ''));
export const recordDistributorPayment = (data) =>
  authFetch('/reloads/distributor-payments', { method: 'POST', body: JSON.stringify(data) });
export const recoverCashShortage = (sessionId, recoveryAmountCents, reason) =>
  authFetch('/reloads/sessions/' + sessionId + '/recover-shortage', {
    method: 'POST',
    body: JSON.stringify({ recoveryAmountCents, reason }),
  });

// Commerce Configuration (R80)
export const getCommerceConfig = () => authFetch('/commerce-config');
export const updateCommerceConfig = (data) =>
  authFetch('/commerce-config', { method: 'PUT', body: JSON.stringify(data) });




// Used by the admin dashboard's axios client (src/services/api.js).
export const getAccessToken = () => (findStore() || (typeof window !== 'undefined' ? localStorage : null))?.getItem(ACCESS_KEY) || null;
export { refreshAccessToken };
