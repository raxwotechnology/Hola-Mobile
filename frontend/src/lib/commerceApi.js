// Thin client for the POS commerce endpoints.
import { authFetch } from './api.js';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
const ACCESS_KEY = 'cellivo_jwt';
const REFRESH_KEY = 'cellivo_refresh';
const stores = () => (typeof window === 'undefined' ? [] : [localStorage, sessionStorage]);
const findStore = () => stores().find((s) => s.getItem(REFRESH_KEY)) || null;

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code || body?.error?.code || null;
    this.data = body?.data;
  }
}

function getBranchHeader() {
  try {
    const branch = typeof window !== 'undefined' && window.localStorage.getItem('branchId');
    if (branch) return { 'x-branch-id': branch };
  } catch {}
  return {};
}

export async function request(method, path, body, { idempotencyKey } = {}) {
  const extraHeaders = {
    ...getBranchHeader(),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
  };

  // If requesting CSV export
  if (path.includes('.csv')) {
    const store = findStore() || (typeof window !== 'undefined' ? localStorage : null);
    const token = store?.getItem(ACCESS_KEY);
    const res = await fetch(`${API_BASE}/pos${path}`, {
      method,
      headers: { ...extraHeaders, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      console.log('DEBUG', json);
      throw new ApiError(res.status, json);
    }
    return res.text();
  }

  try {
    const res = await authFetch(`/pos${path}`, {
      method,
      headers: extraHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return res.data !== undefined ? res.data : res;
  } catch (err) {
    throw new ApiError(err.status || 500, { message: err.message, code: err.code, data: err.data });
  }
}

export const get = (p) => request('GET', p);
export const post = (p, b, o) => request('POST', p, b ?? {}, o);

// one new key per user action, reused if the same action is retried
export const newKey = () =>
  globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
