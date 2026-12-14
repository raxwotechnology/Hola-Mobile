'use client';

import { useEffect, useState } from 'react';
import { AppHeader, Button, Alert } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

const num = (v) => (v === '' ? '' : Number(v));

export default function CommerceSettingsPage() {
  const active = useLoad(() => get('/config'), []);
  const versions = useLoad(() => get('/config/versions'), []);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (active.data) setForm(active.data.values); }, [active.data]);

  const set = (path, value) => setForm((f) => {
    const next = structuredClone(f);
    const keys = path.split('.');
    let o = next;
    keys.slice(0, -1).forEach((k) => { o = o[k]; });
    o[keys.at(-1)] = value;
    return next;
  });

  const save = async (e) => {
    e.preventDefault(); setSaving(true); setMsg({ tone: '', text: '' });
    try {
      const r = await post('/config', { values: form });
      setMsg({ tone: 'success', text: `Saved as version ${r.version}. Old invoices keep the fees they were sold with.` });
      await Promise.all([active.reload(), versions.reload()]);
    } catch (err) {
      setMsg({ tone: 'danger', text: `${err.message} The active settings were not changed.` });
    } finally { setSaving(false); }
  };

  return (
    <>
      <AppHeader chip="Commerce settings" />
      <main className={styles.page}>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <State loading={active.loading} denied={active.denied} error={active.error} onRetry={active.reload}>
          {form && (
            <form className={styles.form} onSubmit={save}>
              <label>Tax (basis points, 100 = 1%)<input type="number" min="0" max="10000" value={form.taxBps} onChange={(e) => set('taxBps', num(e.target.value))} /></label>
              <label>Card fee (basis points)<input type="number" min="0" max="10000" value={form.feeBps.card} onChange={(e) => set('feeBps.card', num(e.target.value))} /></label>
              <label>Koko surcharge (basis points)<input type="number" min="0" max="10000" value={form.feeBps.koko} onChange={(e) => set('feeBps.koko', num(e.target.value))} /></label>
              <label>Koko pays after (days)<input type="number" min="0" max="60" value={form.kokoSettlementDays} onChange={(e) => set('kokoSettlementDays', num(e.target.value))} /></label>
              <label>Free delivery from (cents, 0 = never)<input type="number" min="0" value={form.freeDeliveryThresholdCents} onChange={(e) => set('freeDeliveryThresholdCents', num(e.target.value))} /></label>
              <label>Delivery fee (cents)<input type="number" min="0" value={form.deliveryFeeCents} onChange={(e) => set('deliveryFeeCents', num(e.target.value))} /></label>
              <label>Highest discount allowed (%)<input type="number" min="0" max="100" value={form.maxDiscountPercent} onChange={(e) => set('maxDiscountPercent', num(e.target.value))} /></label>
              <label>Installment grace (days)<input type="number" min="0" max="30" value={form.installmentGraceDays} onChange={(e) => set('installmentGraceDays', num(e.target.value))} /></label>
              <label>Loyalty points earned on
                <select value={form.loyalty.earnBasis} onChange={(e) => set('loyalty.earnBasis', e.target.value)}>
                  <option value="paid">Amount actually paid</option><option value="merchandise_net">Settled merchandise net</option>
                </select>
              </label>
              <label>Loyalty expiry (days, empty = never)<input type="number" min="1" value={form.loyalty.expiryDays ?? ''} onChange={(e) => set('loyalty.expiryDays', e.target.value === '' ? null : Number(e.target.value))} /></label>
              <label>Time zone<input value={form.timezone} onChange={(e) => set('timezone', e.target.value)} /></label>
              <div><Button type="submit">{saving ? 'Saving...' : 'Save as a new version'}</Button></div>
            </form>
          )}
        </State>
        <h3>Version history</h3>
        <State loading={versions.loading} denied={versions.denied} error={versions.error} onRetry={versions.reload} empty={!(versions.data || []).length} emptyText="No saved versions yet. Defaults are in use.">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Version</th><th>Saved</th><th>Card fee</th><th>Koko</th><th>Tax</th></tr></thead>
              <tbody>{(versions.data || []).map((v) => (
                <tr key={v._id}><td>{v.version}</td><td>{new Date(v.createdAt).toLocaleString()}</td><td>{v.values?.feeBps?.card}</td><td>{v.values?.feeBps?.koko}</td><td>{v.values?.taxBps}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </State>
      </main>
    </>
  );
}
