'use client';

import { useState } from 'react';
import { AppHeader, Button, Badge, Alert, money } from '../../../components/ui';
import { get, post } from '../../../lib/commerceApi';
import useLoad from '../_commerce/useLoad';
import State from '../_commerce/State';
import styles from '../_commerce/commerce.module.css';

const blankTpl = { key: '', name: '', kind: 'fixed', amount: '', usageLimit: 1, minOrder: '' };
const blankPromo = { key: '', name: '', type: 'percent', percent: '', fixed: '', buyQty: 1, getQty: 1, minOrder: '', priority: 10, stackable: true };

export default function VouchersPage() {
  const [tab, setTab] = useState('vouchers');
  const [msg, setMsg] = useState({ tone: '', text: '' });
  const [tpl, setTpl] = useState(blankTpl);
  const [promo, setPromo] = useState(blankPromo);
  const [issueKey, setIssueKey] = useState('');
  const [issued, setIssued] = useState([]);
  const [lookup, setLookup] = useState('');
  const [hist, setHist] = useState(null);
  const templates = useLoad(() => get('/vouchers/templates'), []);
  const promos = useLoad(() => get('/vouchers/promotions'), []);

  const run = async (fn, ok) => {
    setMsg({ tone: '', text: '' });
    try { const r = await fn(); setMsg({ tone: 'success', text: ok }); return r; }
    catch (e) { setMsg({ tone: 'danger', text: e.status == 403 ? 'You do not have permission for this.' : e.message }); return null; }
  };

  const saveTemplate = async (e) => {
    e.preventDefault();
    const body = { name: tpl.name, kind: tpl.kind, usageLimit: Number(tpl.usageLimit), minOrderCents: Math.round(Number(tpl.minOrder || 0) * 100) };
    if (tpl.kind === 'percent') body.percentBps = Math.round(Number(tpl.amount) * 100); else body.fixedCents = Math.round(Number(tpl.amount) * 100);
    if (await run(() => post(`/vouchers/templates/${encodeURIComponent(tpl.key)}`, body), 'Template saved as a new version.')) { setTpl(blankTpl); templates.reload(); }
  };

  const savePromo = async (e) => {
    e.preventDefault();
    const body = { name: promo.name, type: promo.type, priority: Number(promo.priority), stackable: promo.stackable, minOrderCents: Math.round(Number(promo.minOrder || 0) * 100), target: { all: true } };
    if (promo.type === 'percent') body.percentBps = Math.round(Number(promo.percent) * 100);
    if (promo.type === 'fixed') body.fixedCents = Math.round(Number(promo.fixed) * 100);
    if (promo.type === 'buy_x_get_y') { body.buyQty = Number(promo.buyQty); body.getQty = Number(promo.getQty); }
    if (await run(() => post(`/vouchers/promotions/${encodeURIComponent(promo.key)}`, body), 'Rule saved as a new version.')) { setPromo(blankPromo); promos.reload(); }
  };

  const issue = async () => {
    const r = await run(() => post('/vouchers/issue', { key: issueKey, count: 1 }), 'Voucher issued.');
    console.log('DEBUG', r);
    if (r) setIssued(r);
  };

  const find = async () => {
    const r = await run(() => get(`/vouchers/history/${encodeURIComponent(lookup.trim())}`), 'Found.');
    setHist(r);
  };

  return (
    <>
      <AppHeader chip="Vouchers and promotions" />
      <main className={styles.page}>
        <div className={styles.tabs} role="tablist">
          {[['vouchers', 'Vouchers'], ['promotions', 'Promotion rules']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} type="button" className={`${styles.tab} ${tab === k ? styles.tabActive : ''}`} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        {msg.text && <Alert tone={msg.tone}>{msg.text}</Alert>}

        {tab === 'vouchers' && (
          <>
            <form className={styles.form} onSubmit={saveTemplate}>
              <label>Template key<input required value={tpl.key} onChange={(e) => setTpl({ ...tpl, key: e.target.value })} placeholder="welcome" /></label>
              <label>Name<input required value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} /></label>
              <label>Type<select value={tpl.kind} onChange={(e) => setTpl({ ...tpl, kind: e.target.value })}><option value="fixed">Fixed amount</option><option value="percent">Percent</option></select></label>
              <label>{tpl.kind === 'percent' ? 'Percent off' : 'Amount off'}<input required type="number" min="0.01" step="0.01" value={tpl.amount} onChange={(e) => setTpl({ ...tpl, amount: e.target.value })} /></label>
              <label>Uses per voucher<input type="number" min="1" value={tpl.usageLimit} onChange={(e) => setTpl({ ...tpl, usageLimit: e.target.value })} /></label>
              <label>Minimum order<input type="number" min="0" step="0.01" value={tpl.minOrder} onChange={(e) => setTpl({ ...tpl, minOrder: e.target.value })} /></label>
              <div><Button type="submit">Save template</Button></div>
            </form>
            <State loading={templates.loading} denied={templates.denied} error={templates.error} onRetry={templates.reload} empty={!(templates.data || []).length} emptyText="No voucher templates yet.">
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Key</th><th>Version</th><th>Name</th><th>Discount</th><th>Uses</th><th /></tr></thead>
                <tbody>{(templates.data || []).map((t) => (
                  <tr key={t._id}><td>{t.key}</td><td>{t.version}</td><td>{t.name}</td><td>{t.kind === 'percent' ? `${t.percentBps / 100}%` : money(t.fixedCents)}</td><td>{t.usageLimit}</td>
                    <td><Button variant="secondary" onClick={() => setIssueKey(t.key)}>Use for issuing</Button></td></tr>
                ))}</tbody></table></div>
            </State>
            <div className={styles.bar}>
              <input aria-label="Template key to issue" value={issueKey} onChange={(e) => setIssueKey(e.target.value)} placeholder="Template key" />
              <Button disabled={!issueKey} onClick={issue}>Issue voucher</Button>
              {issued.map((v) => <Badge key={v._id} tone="success">{v.code}</Badge>)}
            </div>
            <div className={styles.bar}>
              <input aria-label="Voucher code" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Voucher code" />
              <Button variant="secondary" disabled={!lookup} onClick={find}>Usage history</Button>
            </div>
            {hist && <p>Used {hist.usedCount} of {hist.usageLimit}, {hist.reservedCount} held in carts. Redeemed on {hist.redemptions.length} invoice(s) ({hist.templateKey} v{hist.templateVersion}).</p>}
          </>
        )}

        {tab === 'promotions' && (
          <>
            <form className={styles.form} onSubmit={savePromo}>
              <label>Rule key<input required value={promo.key} onChange={(e) => setPromo({ ...promo, key: e.target.value })} placeholder="weekend-10" /></label>
              <label>Name<input required value={promo.name} onChange={(e) => setPromo({ ...promo, name: e.target.value })} /></label>
              <label>Type<select value={promo.type} onChange={(e) => setPromo({ ...promo, type: e.target.value })}><option value="percent">Percent off</option><option value="fixed">Fixed off per unit</option><option value="buy_x_get_y">Buy X get Y free</option></select></label>
              {promo.type === 'percent' && <label>Percent<input required type="number" min="0.01" max="100" step="0.01" value={promo.percent} onChange={(e) => setPromo({ ...promo, percent: e.target.value })} /></label>}
              {promo.type === 'fixed' && <label>Amount off per unit<input required type="number" min="0.01" step="0.01" value={promo.fixed} onChange={(e) => setPromo({ ...promo, fixed: e.target.value })} /></label>}
              {promo.type === 'buy_x_get_y' && <><label>Buy<input type="number" min="1" value={promo.buyQty} onChange={(e) => setPromo({ ...promo, buyQty: e.target.value })} /></label><label>Get free<input type="number" min="1" value={promo.getQty} onChange={(e) => setPromo({ ...promo, getQty: e.target.value })} /></label></>}
              <label>Minimum order<input type="number" min="0" step="0.01" value={promo.minOrder} onChange={(e) => setPromo({ ...promo, minOrder: e.target.value })} /></label>
              <label>Order of use (lower first)<input type="number" value={promo.priority} onChange={(e) => setPromo({ ...promo, priority: e.target.value })} /></label>
              <label><span>Can combine with other rules</span><input type="checkbox" checked={promo.stackable} onChange={(e) => setPromo({ ...promo, stackable: e.target.checked })} /></label>
              <div><Button type="submit">Save rule</Button></div>
            </form>
            <p className={styles.note}>Buy X get Y uses a proposed grouping: eligible units are sorted by price and grouped; the cheapest units in each full group are free. Confirm this with the business before relying on it.</p>
            <State loading={promos.loading} denied={promos.denied} error={promos.error} onRetry={promos.reload} empty={!(promos.data || []).length} emptyText="No promotion rules yet.">
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th>Key</th><th>Version</th><th>Name</th><th>Type</th><th>Order</th><th>Combines</th><th>Active</th></tr></thead>
                <tbody>{(promos.data || []).map((p) => (
                  <tr key={p._id}><td>{p.key}</td><td>{p.version}</td><td>{p.name}</td><td>{p.type.replace(/_/g, ' ')}</td><td>{p.priority}</td><td>{p.stackable ? 'yes' : 'no'}</td><td>{p.active ? 'yes' : 'no'}</td></tr>
                ))}</tbody></table></div>
            </State>
          </>
        )}
      </main>
    </>
  );
}
