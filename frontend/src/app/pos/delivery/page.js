'use client';

import { useState } from 'react';
import { AppHeader, Button, Badge, Alert } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

/** The driver's own jobs only (the server filters by the signed-in user). */
export default function MyDeliveriesPage() {
  const { data, loading, denied, error, reload } = useLoad(() => get('/orders/delivery/my-jobs'), []);
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [proof, setProof] = useState({});
  const [busy, setBusy] = useState('');

  const act = async (job, action, body = {}) => {
    setBusy(job._id); setMsg({ tone: '', text: '' });
    try { await post(`/orders/delivery/${job._id}/${action}`, body); setMsg({ tone: 'success', text: 'Saved.' }); await reload(); }
    catch (e) { setMsg({ tone: 'danger', text: e.message }); }
    finally { setBusy(''); }
  };

  const fail = (job) => {
    const reason = window.prompt('Why did the delivery fail?');
    if (reason) act(job, 'fail', { reason });
  };

  const jobs = data || [];
  return (
    <>
      <AppHeader chip="My deliveries" />
      <main className={styles.page}>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <State loading={loading} denied={denied} error={error} onRetry={reload} empty={!jobs.length} emptyText="No deliveries assigned to you.">
          {jobs.map((j) => (
            <section key={j._id} className={styles.form} aria-label={`Delivery for ${j.contact?.name || 'customer'}`}>
              <div>
                <strong>{j.contact?.name || 'Customer'}</strong> <Badge tone={j.status === 'failed_attempt' ? 'warning' : 'neutral'}>{j.status.replace(/_/g, ' ')}</Badge>
                <div>{j.contact?.phone && <a href={`tel:${j.contact.phone}`}>{j.contact.phone}</a>}</div>
                <div className={styles.note}>{j.contact?.address}</div>
                {j.cod?.status === 'pending' && <div>Collect cash: {(j.cod.expectedCents / 100).toFixed(1)}</div>}
              </div>
              <div className={styles.row}>
                {['assigned', 'failed_attempt'].includes(j.status) && <Button disabled={busy === j._id} onClick={() => act(j, 'start')}>Out for delivery</Button>}
                {j.status === 'out_for_delivery' && (
                  <>
                    <input aria-label="Proof of delivery link" placeholder="Proof photo link" value={proof[j._id] || ''} onChange={(e) => setProof({ ...proof, [j._id]: e.target.value })} />
                    <Button disabled={busy === j._id || !proof[j._id]} onClick={() => act(j, 'deliver', { proofUrl: proof[j._id] })}>Delivered</Button>
                    <Button variant="secondary" disabled={busy === j._id} onClick={() => fail(j)}>Failed attempt</Button>
                  </>
                )}
              </div>
            </section>
          ))}
        </State>
      </main>
    </>
  );
}
