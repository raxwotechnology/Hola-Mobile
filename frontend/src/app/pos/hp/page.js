'use client';

import { useState } from 'react';
import { AppHeader, Button, Alert, money } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

/** Correct an installment (HP) schedule. Paid rows are locked, the total stays the same, and every change is kept in the history. */
export default function HpCorrectionsPage() {
  const [planId, setPlanId] = useState('');
  const [loaded, setLoaded] = useState('');
  const [draft, setDraft] = useState({ n: '', amount: '', dueDate: '' });
  const [staged, setStaged] = useState([]);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const hist = useLoad(() => (loaded ? get(`/warranty/plans/${loaded}/history`) : Promise.resolve([])), [loaded]);

  const stage = () => {
    const change = { installmentNumber: Number(draft.n) };
    if (draft.amount !== '') change.amountCents = Math.round(Number(draft.amount) * 100);
    if (draft.dueDate) change.dueDate = draft.dueDate;
    setStaged([...staged.filter((c) => c.installmentNumber !== change.installmentNumber), change]);
    setDraft({ n: '', amount: '', dueDate: '' });
  };

  const submit = async () => {
    setMsg({ tone: '', text: '' });
    try {
      const r = await post(`/warranty/plans/${loaded}/correct`, { changes: staged, reason });
      console.log('DEBUG', r);
      setMsg({ tone: 'success', text: `Saved as version ${r.version}. The previous schedule is in the history.` });
      setStaged([]); setReason(''); await hist.reload();
    } catch (e) { setMsg({ tone: 'danger', text: e.status === 403 ? 'You do not have permission for this.' : e.message }); }
  };

  const versions = hist.data || [];
  return (
    <>
      <AppHeader chip="HP schedule corrections" />
      <main className={styles.page}>
        <form className={styles.bar} onSubmit={(e) => { e.preventDefault(); setLoaded(planId.trim()); }}>
          <input aria-label="Plan id" placeholder="Installment plan id" value={planId} onChange={(e) => setPlanId(e.target.value)} />
          <Button type="submit" disabled={!planId.trim()}>Load history</Button>
        </form>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {!loaded && <p className={styles.empty}>Enter a plan id. Changes must keep the schedule adding up to the financed amount; paid instalments cannot change.</p>}
        {loaded && (
          <>
            <div className={styles.form}>
              <label>Instalment number<input type="number" min="1" value={draft.n} onChange={(e) => setDraft({ ...draft, n: e.target.value })} /></label>
              <label>New amount<input type="number" min="0" step="0.01" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} /></label>
              <label>New due date<input type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} /></label>
              <div><Button variant="secondary" disabled={!draft.n || (draft.amount === '' && !draft.dueDate)} onClick={stage}>Add change</Button></div>
            </div>
            {staged.length > 0 && (
              <>
                <ul>{staged.map((c) => <li key={c.installmentNumber}>#{c.installmentNumber}{c.amountCents !== undefined && ` amount ${money(c.amountCents)}`}{c.dueDate && ` due ${c.dueDate}`}</li>)}</ul>
                <div className={styles.form}>
                  <label>Reason (required)<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
                  <div><Button disabled={!reason.trim()} onClick={submit}>Save correction</Button></div>
                </div>
              </>
            )}
            <h3>History</h3>
            <State loading={hist.loading} denied={hist.denied} error={hist.error} onRetry={hist.reload} empty={!versions.length} emptyText="No corrections yet.">
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Version</th><th>When</th><th>Reason</th><th>Changes</th><th className={styles.num}>Total before</th></tr></thead>
                <tbody>{versions.map((v) => (
                  <tr key={v._id}><td>{v.version}</td><td>{new Date(v.createdAt).toLocaleString()}</td><td>{v.reason}</td>
                    <td>{v.changes.map((c) => `#${c.installmentNumber}`).join(', ')}</td>
                    <td className={styles.num}>{money(v.scheduleBefore.reduce((s, r) => s + r.amountCents, 0))}</td></tr>
                ))}</tbody></table></div>
            </State>
          </>
        )}
      </main>
    </>
  );
}
