'use client';

import { useMemo, useState } from 'react';
import { AppHeader, Button, Badge, Alert, money } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

const FILTERS = [['all', 'All'], ['awaiting', 'Awaiting'], ['late', 'Late'], ['received', 'Received'], ['due7', 'Due in 7 days']];

export default function KokoPage() {
  const [filter, setFilter] = useState('awaiting');
  const [picked, setPicked] = useState({});
  const [bankReference, setBankReference] = useState('');
  const [deposit, setDeposit] = useState('');
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [busy, setBusy] = useState(false);
  const { data, loading, denied, error, reload } = useLoad(() => get(`/koko?filter=${filter}`), [filter]);

  const rows = data?.rows || [];
  const selected = useMemo(() => rows.filter((r) => picked[r._id] && r.status === 'awaiting'), [rows, picked]);
  const total = selected.reduce((s, r) => s + r.receivableCents, 0);

  const receive = async () => {
    setBusy(true); setMsg({ tone: '', text: '' });
    try {
      await post('/koko/received', { ids: selected.map((r) => r._id), bankReference, depositCents: Math.floor(Number(deposit) * 100) });
      setMsg({ tone: 'success', text: `${selected.length} settlement(s) marked received.` });
      setPicked({}); setBankReference(''); setDeposit(''); await reload();
    } catch (e) { setMsg({ tone: 'danger', text: e.status === 422 ? `${e.message} Check the deposit amount against the bank statement.` : e.message }); }
    finally { setBusy(false); }
  };

  const undo = async (row) => {
    const reason = window.prompt('Reason for undoing this settlement (recorded as a reversal)');
    if (!reason) return;
    try { await post(`/koko/${row._id}/undo`, { reason }); setMsg({ tone: 'success', text: 'Undone. The reversal is in the ledger.' }); await reload(); }
    catch (e) { setMsg({ tone: 'danger', text: e.status === 403 ? 'Only a manager can undo a settlement.' : e.message }); }
  };

  return (
    <>
      <AppHeader chip="Koko settlements" />
      <main className={styles.page}>
        <div className={styles.tabs} role="tablist">
          {FILTERS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} type="button" className={`${styles.tab} ${filter === k ? styles.tabActive : ''}`} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <State loading={loading} denied={denied} error={error} onRetry={reload} empty={!rows.length} emptyText="No settlements in this view.">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th /><th>Invoice</th><th className={styles.num}>Customer paid</th><th className={styles.num}>Koko charge</th><th className={styles.num}>You receive</th><th>Due</th><th>Status</th><th>Bank ref</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td><input type="checkbox" aria-label={`Select ${r.invoiceNumber}`} disabled={r.status !== 'awaiting'} checked={!!picked[r._id]} onChange={(e) => setPicked({ ...picked, [r._id]: e.target.checked })} /></td>
                    <td>{r.invoiceNumber}</td>
                    <td className={styles.num}>{money(r.customerChargeCents)}</td>
                    <td className={styles.num}>{money(r.surchargeCents)}</td>
                    <td className={styles.num}>{money(r.receivableCents)}</td>
                    <td>{new Date(r.dueDate).toLocaleDateString()}</td>
                    <td><Badge tone={r.status === 'received' ? 'success' : r.bucket === 'late' ? 'danger' : 'neutral'}>{r.status === 'awaiting' && r.bucket === 'late' ? 'late' : r.status}</Badge></td>
                    <td>{r.bankReference || '-'}</td>
                    <td>{r.status === 'received' && <Button variant="secondary" onClick={() => undo(r)}>Undo</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.note}>The customer surcharge belongs to Koko; your receivable is the product amount. Waiting: {money(data?.totals?.receivableCents || 0)}</p>
          {selected.length > 0 && (
            <div className={styles.form}>
              <label>Bank reference<input value={bankReference} onChange={(e) => setBankReference(e.target.value)} placeholder="From the bank statement" /></label>
              <label>Deposit amount (must equal {money(total)})<input type="number" step="0.01" min="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></label>
              <Button disabled={busy || !bankReference || !deposit} onClick={receive}>Mark {selected.length} received</Button>
            </div>
          )}
        </State>
      </main>
    </>
  );
}
