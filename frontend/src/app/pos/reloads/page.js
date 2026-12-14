'use client';

import { useState } from 'react';
import { AppHeader, Button, Alert, money } from '../../../components/ui';
import { get, post, newKey } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

const today = () => new Date().toLocaleDateString('en-CA');

export default function ReloadsPage() {
  const [tab, setTab] = useState('sheet');
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const run = async (fn, ok) => {
    setMsg({ tone: '', text: '' });
    try { const r = await fn(); setMsg({ tone: 'success', text: ok }); return r; }
    catch (e) { setMsg({ tone: 'danger', text: e.status === 403 ? 'You do not have permission for this.' : e.message }); return null; }
  };
  return (
    <>
      <AppHeader chip="Reloads and cash" />
      <main className={styles.page}>
        <div className={styles.tabs} role="tablist">
          {[['sheet', 'Daily sheet'], ['ledger', 'Reload ledger'], ['distributor', 'Distributor payments'], ['recovery', 'Shortage recovery']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" className={`${styles.tab} ${tab === k ? styles.tabActive : ''}`} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {tab === 'sheet' && <Sheet run={run} />}
        {tab === 'ledger' && <Ledger run={run} />}
        {tab === 'distributor' && <Distributor run={run} />}
        {tab === 'recovery' && <Recovery run={run} />}
      </main>
    </>
  );
}

function Sheet({ run }) {
  const [f, setF] = useState({ operator: '', date: today(), denomination: '', firstOpening: '' });
  const [sheet, setSheet] = useState(null);
  const [closing, setClosing] = useState({});
  const [add, setAdd] = useState({});

  const open = async (e) => {
    e.preventDefault();
    const d = Math.round(Number(f.denomination) * 100);
    const r = await run(() => post('/reloads/sheets/open', { operator: f.operator, date: f.date, denominationsCents: d ? [d] : [], firstOpening: d ? { [d]: Number(f.firstOpening || 0) } : {} }), 'Sheet is open.');
    console.log('DEBUG', r);
    if (r) setSheet(r);
  };
  const addStock = async (d) => { const r = await run(() => post(`/reloads/sheets/${sheet._id}/add`, { denominationCents: d, qty: Number(add[d]) }), 'Stock added.'); if (r) { setSheet(r); setAdd({ ...add, [d]: '' }); } };
  const close = async () => { const r = await run(() => post(`/reloads/sheets/${sheet._id}/close`, { closing: Object.fromEntries(Object.entries(closing).map(([k, v]) => [k, Number(v)])) }), 'Sheet closed.'); if (r) setsheet(r); };
  const reopen = async () => { const reason = window.prompt('Reason for reopening (kept in the correction history)'); if (!reason) return; const r = await run(() => post(`/reloads/sheets/${sheet._id}/reopen`, { reason }), 'Sheet reopened.'); if (r) setSheet(r); };

  return (
    <>
      <form className={styles.form} onSubmit={open}>
        <label>Operator<input required value={f.operator} onChange={(e) => setF({ ...f, operator: e.target.value })} placeholder="Dialog" /></label>
        <label>Date<input required type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label>Denomination (first day only)<input type="number" min="1" step="0.01" value={f.denomination} onChange={(e) => setF({ ...f, denomination: e.target.value })} /></label>
        <label>Starting count (first day only)<input type="number" min="0" value={f.firstOpening} onChange={(e) => setF({ ...f, firstOpening: e.target.value })} /></label>
        <div><Button type="submit">Open or load sheet</Button></div>
      </form>
      {!sheet && <p className={styles.empty}>Open a day to see its sheet. Opening counts come from the previous closing.</p>}
      {sheet && (
        <>
          <div className={styles.tableWrap}><table className={styles.table}>
            <thead><tr><th>Denomination</th><th className={styles.num}>Opening</th><th className={styles.num}>Added</th><th className={styles.num}>Closing</th><th className={styles.num}>Sold</th><th className={styles.num}>Value</th></tr></thead>
            <tbody>{sheet.rows.map((r) => (
              <tr key={r.denominationCents}>
                <td>{money(r.denominationCents)}</td><td className={styles.num}>{r.opening}</td>
                <td className={styles.num}>{r.added} {sheet.status === 'open' && <><input aria-label="Add stock" style={{ width: 70 }} type="number" min="1" value={add[r.denominationCents] || ''} onChange={(e) => setAdd({ ...add, [r.denominationCents]: e.target.value })} /><Button variant="secondary" disabled={!add[r.denominationCents]} onClick={() => addStock(r.denominationCents)}>Add</Button></>}</td>
                <td className={styles.num}>{sheet.status === 'open' ? <input aria-label="Closing count" style={{ width: 80 }} type="number" min="0" value={closing[r.denominationCents] ?? ''} onChange={(e) => setClosing({ ...closing, [r.denominationCents]: e.target.value })} /> : r.closing}</td>
                <td className={styles.num}>{r.closing == null ? '-' : r.sold}</td>
                <td className={styles.num}>{r.closing == null ? '-' : money(r.grossCents)}</td>
              </tr>
            ))}</tbody></table></div>
          <div className={styles.row}>
            {sheet.status === 'open' ? <Button onClick={close} disabled={sheet.rows.some((r) => closing[r.denominationCents] === undefined || closing[r.denominationCents] === '')}>Close sheet</Button> : <Button variant="secondary" onClick={reopen}>Reopen (manager)</Button>}
            <span className={styles.note}>Cost and commission are not posted to finance yet; that rule is still to be agreed.</span>
          </div>
        </>
      )}
    </>
  );
}

function Ledger({ run }) {
  const [f, setF] = useState({ operator: '', denomination: '', qty: '', receiptRef: '' });
  const list = useLoad(() => get('/reloads/transactions'), []);
  const submit = async (e) => {
    e.preventDefault();
    const key = newKey();
    if (await run(() => post('/reloads/transactions', { operator: f.operator, denominationCents: Math.round(Number(f.denomination) * 100), qty: Number(f.qty), receiptRef: f.receiptRef }, { idempotencyKey: key }), 'Recorded.')) { setF({ ...f, qty: '', receiptRef: '' }); list.reload(); }
  };
  const reverse = async (t) => { const reason = window.prompt('Reason for the reversal'); if (reason && await run(() => post(`/reloads/transactions/${t._id}/reverse`, { reason }), 'Reversed.')) list.reload(); };
  const rows = list.data || [];
  return (
    <>
      <form className={styles.form} onSubmit={submit}>
        <label>Operator<input required value={f.operator} onChange={(e) => setF({ ...f, operator: e.target.value })} /></label>
        <label>Denomination<input required type="number" min="1" step="0.01" value={f.denomination} onChange={(e) => setF({ ...f, denomination: e.target.value })} /></label>
        <label>Quantity<input required type="number" min="1" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></label>
        <label>Receipt reference<input value={f.receiptRef} onChange={(e) => setF({ ...f, receiptRef: e.target.value })} /></label>
        <div><Button type="submit">Record reload</Button></div>
      </form>
      <State loading={list.loading} denied={list.denied} error={list.error} onRetry={list.reload} empty={!rows.length} emptyText="No reload transactions yet.">
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>When</th><th>Operator</th><th>Type</th><th className={styles.num}>Qty</th><th className={styles.num}>Amount</th><th>Receipt</th><th /></tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t._id}><td>{new Date(t.createdAt).toLocaleString()}</td><td>{t.operator}</td><td>{t.type}</td><td className={styles.num}>{t.qty}</td><td className={styles.num}>{money(t.amountCents)}</td><td>{t.receiptRef || '-'}</td>
              <td>{t.type === 'sale' && <Button variant="secondary" onClick={() => reverse(t)}>Reverse</Button>}</td></tr>
          ))}</tbody></table></div>
      </State>
    </>
  );
}

function Distributor({ run }) {
  const [f, setF] = useState({ operator: '', amount: '', method: 'bank_transfer', reference: '' });
  const [key, setKey] = useState(newKey());
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => post('/reloads/distributor-payments', { operator: f.operator, amountCents: Math.round(Number(f.amount) * 100), method: f.method, reference: f.reference }, { idempotencyKey: key }), 'Payment recorded as reload float (an asset, not an expense).')) { setKey(newKey()); setF({ ...f, amount: '', reference: '' }); }
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <label>Distributor<input required value={f.operator} onChange={(e) => setF({ ...f, operator: e.target.value })} /></label>
      <label>Amount<input required type="number" min="0.01" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label>Method<select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option></select></label>
      <label>Reference<input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></label>
      <div><Button type="submit">Record payment</Button></div>
    </form>
  );
}

function Recovery({ run }) {
  const [sessionId, setSessionId] = useState('');
  const [loaded, setLoaded] = useState('');
  const [amount, setAmount] = useState('');
  const rec = useLoad(() => (loaded ? get(`/reloads/recovery/${loaded}`) : Promise.resolve(null)), [loaded]);
  const r = rec.data;
  const reqRecovery = async () => { if (await run(() => post(`/reloads/recovery/${loaded}/request`, { amountCents: Math.round(Number(amount) * 100) }), 'Request recorded.')) { setAmount(''); rec.reload(); } };
  const act = async (id, what) => { if (await run(() => post(`/reloads/recovery/${loaded}/requests/${id}/${what}`), what === 'approve' ? 'Approved and sent to payroll.' : 'Cancelled.')) rec.reload(); };
  return (
    <>
      <div className={styles.bar}>
        <input aria-label="Closed shift id" placeholder="Closed shift (session) id" value={sessionId} onChange={(e) => setSessionId(e.target.value)} />
        <Button variant="secondary" disabled={!sessionId} onClick={() => setLoaded(sessionId.trim())}>Load</Button>
      </div>
      {loaded && (
        <State loading={rec.loading} denied={rec.denied} error={rec.error} onRetry={rec.reload} empty={!r} emptyText="No recovery has been requested for this shift yet.">
          {r && <p>Shortage {money(r.shortCents)}. Already asked for {money(r.committedCents)}. Still open to recover {money(r.shortCents - r.committedCents)}.</p>}
        </State>
      )}
      {loaded && (
        <div className={styles.bar}>
          <input aria-label="Amount to recover" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
          <Button disabled={!amount} onClick={reqRecovery}>Request deduction</Button>
        </div>
      )}
      {r?.requests?.length > 0 && (
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>When</th><th className={styles.num}>Amount</th><th>Status</th><th /></tr></thead>
          <tbody>{r.requests.map((q) => (
            <tr key={q._id}><td>{new Date(q.at).toLocaleString()}</td><td className={styles.num}>{money(q.amountCents)}</td><td>{q.status}</td>
              <td>{q.status === 'requested' && <div className={styles.row}><Button onClick={() => act(q._id, 'approve')}>Approve</Button><Button variant="secondary" onClick={act(q._id, 'cancel')}>Cancel</Button></div>}</td></tr>
          ))}</tbody></table></div>
      )}
      <p className={styles.note}>Approval must come from someone other than the person who asked. Deductions go to payroll only once, and never above the shortage.</p>
    </>
  );
}
