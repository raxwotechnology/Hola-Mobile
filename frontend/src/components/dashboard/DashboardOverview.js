'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { getDashboardMetrics } from '../../lib/api';
import styles from './dashboard.module.css';

function formatRupees(cents = 0) {
  const r = (Number(cents) || 0) / 100;
  return `Rs ${r.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function today() {
  return new Date().toLocaleDateString('en-LK', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function titleCase(s = '') {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const PERIODS = [
  ['today', 'Today'],
  ['this_week', 'This week'],
  ['this_month', 'This month'],
];
const PERIOD_LABEL = { today: "Today's sales", this_week: "This week's sales", this_month: "This month's sales" };

const KIND = {
  sale: { label: 'Sale', cls: styles.kindSale },
  repair_intake: { label: 'Intake', cls: '' },
};

function Metric({ label, value, helper, warn }) {
  return (
    <article className={styles.metric}>
      <span className={styles.metricLabel}>{label}</span>
      <strong className={`${styles.metricValue} ${warn ? styles.metricWarn : ''}`} style={{ display: 'block' }}>{value}</strong>
      <span className={styles.metricHelper}>{helper}</span>
    </article>
  );
}

export default function DashboardOverview({ user }) {
  const [period, setPeriod] = useState('today');
  const [metrics, setMetrics] = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState('');
  const firstName = titleCase(user.name?.split(' ')[0] || '');

  const handlePeriodChange = (p) => {
    setPeriod(p);
    setMetricsLoading(true);
  };

  useEffect(() => {
    let active = true;
    getDashboardMetrics({ period })
      .then((data) => {
        if (active) {
          setMetrics(data);
          setMetricsError('');
        }
      })
      .catch((err) => {
        if (active) setMetricsError(err.message || 'Failed to load dashboard metrics');
      })
      .finally(() => {
        if (active) setMetricsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const overdue = metrics?.overdueRepairs || [];
  const activity = metrics?.recentActivity || [];
  const lowStock = metrics?.lowStockCount ?? 0;

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <div>
          <span className={styles.date}>{today()}</span>
          <h2>{greeting()}, {firstName}</h2>
        </div>
        <div className={styles.segmented} role="group" aria-label="Time period">
          {PERIODS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={period == key} onClick={() => handlePeriodChange(key)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {metricsError ? <div className={styles.error} role="alert">{metricsError}</div> : null}

      <section className={styles.lead} aria-label="Sales">
        <div>
          <div className={styles.leadLabel}>{PERIOD_LABEL[period]}</div>
          <div className={styles.leadValue}>{formatRupees(metrics?.sales?.totalCents ?? 0)}</div>
          <div className={styles.leadHelper}>{metrics?.sales?.count ?? 0} settled invoices</div>
        </div>
        <div className={styles.actions}>
          <Link className={styles.actionPrimary} href="/pos">New sale</Link>
          <Link className={styles.actionGhost} href="/repairs/new">New repair</Link>
          <Link className={styles.actionGhost} href="/inventory">Add stock</Link>
        </div>
      </section>

      <section className={styles.metrics} aria-label="Shop status">
        <Metric
          label="Active repairs"
          value={String(metrics?.activeRepairsCount ?? 0)}
          helper="From received to quality check"
        />
        <Metric
          label="Low stock items"
          value={String(lowStock)}
          helper="At or below reorder level"
          warn={lowStock > 0}
        />
        <Metric
          label="Pending receivables"
          value={formatRupees(metrics?.receivables?.totalCents ?? 0)}
          helper={`${metrics?.receivables?.unpaidInvoicesCount ?? 0} unpaid balances`}
        />
      </section>

      <section className={styles.panels}>
        <article className={styles.panel}>
          <div className={styles.panelHead}>
            <h3>Overdue repairs</h3>
            <Link href="/repairs">View all repairs</Link>
          </div>
          {metricsLoading ? (
            <p className={styles.empty}>Loading overdue repairs...</p>
          ) : overdue.length > 0 ? (
            <ul className={styles.list}>
              {overdue.map((item) => (
                <li key={item.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <Link href={`/repairs/${item.id}`} className={styles.rowTitle}>{item.ticketNo}</Link>
                    <div className={styles.rowSub}>
                      {item.device.brand} {item.device.model}{item.customer?.name ? `, ${item.customer.name}` : ''}
                    </div>
                  </div>
                  <div className={styles.rowEnd}>
                    <span className={styles.overdue}>{item.daysOverdue} days overdue</span>
                    <div className={styles.rowTime}>Stage: {item.stage}</div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>No overdue repairs. Every job is on track.</p>
          )}
        </article>

        <article className={styles.panel}>
          <div className={styles.panelHead}>
            <h3>Recent activity</h3>
            <span>Last 10 events</span>
          </div>
          {metricsLoading ? (
            <p className={styles.empty}>Loading recent activity...</p>
          ) : activity.length > 0 ? (
            <ul className={styles.list}>
              {activity.map((evt, idx) => {
                var kind = KIND[evt.type] || { label: 'Stage', cls: styles.kindStage };
                return (
                  <li key={idx} className={`${styles.row} ${styles.activityRow}`}>
                    <span className={`${styles.kind} ${kind.cls}`}>{kind.label}</span>
                    <div className={styles.rowMain}>
                      <div className={styles.rowTitle}>{evt.title}</div>
                      <div className={styles.rowSub}>{evt.description}</div>
                    </div>
                    <div className={styles.rowEnd}>
                      {evt.amountCents ? <div className={styles.rowAmount}>{formatRupees(evt.amountCents)}</div> : null}
                      <div className={styles.rowTime}>
                        {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>No sales or repair activity yet. New sales and repair intakes will show up here.</p>
          )}
        </article>
      </section>
    </div>
  );
}
