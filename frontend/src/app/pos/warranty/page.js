'use client';

import { useState } from 'react';
import { AppHeader, Button, Badge, Alert } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

export default function WarrantyPage() {
  const [imei, setImei] = useState('');
  const [loaded, setLoaded] = useState('');
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const list = useLoad(() => (loaded ? get(`/warranty/imei/${encodeURIComponent(loaded)}`) : Promise.resolve([])), [loaded]);
  const rows = list.data || [];
  const act = async (fn, ok) => {
    setMsg({ tone: '', text: '' });
    try { await fn(); setMsg({ tone: 'success', text: ok }); await list.reload(); }
    catch (e) { setMsg({ tone: 'danger', text: e.status === 403 ? 'You do not have permission for this.' : e.message }); }
  };
  const claim = (w) => { const issue = window.prompt('What is the problem?'); if (issue) act(() => post(`/warranty/${w._id}/claims`, { issue }), 'Claim recorded.'); };
  const decide = (w, c, status) => { const resolution = window.prompt('Note for the customer record') || ''; act(() => post(`/warranty/${w._id}/claims/${c._id}/decide`, { status, resolution }), `Claim ${status}.`); };

  return (
    <>
      <AppHeader chip="Warranty" />
      <main className={styles.page}>
        <form className={styles.bar} onSubmit={(e) => { e.preventDefault(); setLoaded(imei.trim()); }}>
          <input aria-label="IMEI" placeholder="IMEI number" inputMode="numeric" value={imei} onChange={(e) => setImei(e.target.value)} />
          <Button type="submit" disabled={!imei.trim()}>Look up</Button>
        </form>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {!loaded && <p className={styles.empty}>Enter an IMEI to see its warranty and claims.</p>}
        {loaded && (
          <State loading={list.loading} denied={list.denied} error={list.error} onRetry={list.reload} empty={!rows.length} emptyText="No warranty on record for this IMEI.">
            {rows.map((w) => {
              const active = w.status === 'active' && new Date(w.expiresAt) >= new Date();
              return (
                <section key={w._id} className={styles.form} aria-label={`Warranty ${w.invoiceNumber}`}>
                  <div>
                    <strong>{w.productName}</strong> <Badge tone={active ? 'success' : 'danger'}>{active ? 'in warranty' : 'expired'}</Badge>
                    <div>Invoice {w.invoiceNumber}</div>
                    <div className={styles.note}>{new Date(w.activatedAt).toLocaleDateString()} to {new Date(w.expiresAt).toLocaleDateString()} ({w.termMonths} months)</div>
                  </div>
                  <div>
                    {w.claims.length === 0 && <span className={styles.note}>No claims.</span>}
                    {w.claims.map((c) => (
                      <div key={c._id} className={styles.row}>
                        <span>{c.issue}</span><Badge tone={c.status === 'open' ? 'warning' : c.status === 'resolved' ? 'success' : 'danger'}>{c.status}</Badge>
                        {c.status === 'open' && <><Button variant="secondary" onClick={decide(w, c, 'resolved')}>Resolve</Button><Button variant="secondary" onClick={() => decide(w, c, 'rejected')}>Reject</Button></>}
                      </div>
                    ))}
                  </div>
                  <div>{active && <Button onClick={() => claim(w)}>New claim</Button>}</div>
                </section>
              );
            })}
          </State>
        )}
      </main>
    </>
  );
}
