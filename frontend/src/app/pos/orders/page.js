'use client';

import { useState } from 'react';
import { AppHeader, Button, Badge, Alert, money } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

const STATUS_TONE = { completed: 'success', delivered: 'success', cancelled: 'danger', returned: 'danger', failed_attempt: 'warning' };
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

export default function OrdersPage() {
  const [filters, setFilters] = useState({ status: '', channel: '', paymentStatus: '', q: '' });
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [busy, setBusy] = useState('');
  const { data, loading, denied, error, reload } = useLoad(() => get(`/orders?${qs(filters)}`), [filters.status, filters.channel, filters.paymentStatus, filters.q]);

  const move = async (order, to) => {
    setBusy(order._id); setMsg({ tone: '', text: '' });
    try { await post(`/orders/${order._id}/status`, { to }); setMsg({ tone: 'success', text: `${order.invoiceNumber} is now ${to.replace(/_/g, ' ')}.` }); await reload(); }
    catch (e) { setMsg({ tone: 'danger', text: e.message }); }
    finally { setBusy(''); }
  };

  const share = async (order) => {
    const confirmedPhone = window.prompt('Type the customer\'s WhatsApp number to confirm it');
    if (!confirmedPhone) return;
    const call = (overrideReason) => post(`/warranty/invoices/${order.invoiceId}/share`, { confirmedPhone, overrideReason });
    try {
      let r;
      try { r = await call(); }
      catch (e) {
        if (e.code != 'RECIPIENT_MISMATCH') throw e;
        const reason = window.prompt('That is not the number on the invoice. Why send it to this number?');
        if (!reason) return;
        r = await call(reason);
      }
      window.open(r.url, '_blank', 'noopener'); // a person presses send in WhatsApp
    } catch (e) { setMsg({ tone: 'danger', text: e.message }); }
  };

  const assign = async (order) => {
    var driverId = window.prompt('Driver user id');
    if (!driverId) return;
    setBusy(order._id);
    try { await post(`/orders/${order._id}/assign`, { driverId }); setMsg({ tone: 'success', text: 'Driver assigned.' }); await reload(); }
    catch (e) { setMsg({ tone: 'danger', text: e.message }); }
    finally { setBusy(''); }
  };

  const rows = data?.rows || [];
  return (
    <>
      <AppHeader chip="Orders" />
      <main className={styles.page}>
        <div className={styles.bar}>
          <input aria-label="Search invoice number" placeholder="Invoice number" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
          <select aria-label="Order status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>
            {['pending', 'confirmed', 'assigned', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'completed', 'failed_attempt', 'cancelled', 'returned'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select>
          <select aria-label="Channel" value={filters.channel} onChange={(e) => setFilters({ ...filters, channel: e.target.value })}>
            <option value="">Web + POS</option><option value="web">Web</option><option value="pos">POS</option>
          </select>
          <select aria-label="Payment status" value={filters.paymentStatus} onChange={(e) => setFilters({ ...filters, paymentStatus: e.target.value })}>
            <option value="">Any payment</option><option value="unpaid">Unpaid</option><option value="partially_paid">Partly paid</option><option value="paid">Paid</option>
          </select>
          <a href={`/api/pos/orders/export.csv?${qs(filters)}`}><Button variant="secondary">Export CSV</Button></a>
        </div>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <State loading={loading} denied={denied} error={error} onRetry={reload} empty={!rows.length} emptyText="No orders match these filters.">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>Invoice</th><th>Channel</th><th>Order</th><th>Fulfillment</th><th>Payment</th><th>COD</th><th className={styles.num}>Total</th><th>Move to</th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o._id}>
                    <td>{o.invoiceNumber}</td>
                    <td>{o.channel}</td>
                    <td><Badge tone={STATUS_TONE[o.orderStatus] || 'neutral'}>{o.orderStatus.replace(/_/g, ' ')}</Badge></td>
                    <td>{o.fulfillmentStatus}</td>
                    <td>{o.paymentStatus.replace(/_/g, ' ')}</td>
                    <td>{o.codStatus === 'none' ? '-' : o.codStatus}</td>
                    <td className={styles.num}>{money(o.totalCents)}</td>
                    <td>
                      <div className={styles.row}>
                        {(o.allowedNext || []).map((s) => (
                          <Button key={s} variant="secondary" disabled={busy === o._id} onClick={() => move(o, s)}>{s.replace(/_/g, ' ')}</Button>
                        ))}
                        <Button variant="secondary" onClick={() => share(o)}>WhatsApp</Button>
                        {o.orderStatus === 'confirmed' && <Button variant="secondary" disabled={busy === o._id} onClick={() => assign(o)}>Assign driver</Button>}
                        
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>{data?.total} orders. Delivered does not mean paid: the payment and COD columns are tracked separately.</p>
        </State>
      </main>
    </>
  );
}
