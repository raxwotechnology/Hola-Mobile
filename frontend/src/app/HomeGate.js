'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { checkHealth, clearSession, getAuthProfile, hasSession, logoutUser } from '../lib/api';
import { HOME_BY_ROLE, MENU_PERMISSION, can } from '../lib/permissions';
import NotificationBell from '../components/NotificationBell';
import DashboardOverview from '../components/dashboard/DashboardOverview';
import styles from './page.module.css';

// Sidebar menu (SRS 4.1 / Figure 10.6)
const NAV = [
  { items: ['Dashboard', 'New Sale', 'Orders', 'Delivery', 'Inventory', 'Purchases', 'Repairs', 'Customers'] },
  { label: 'Sales & Services', items: ['Warranty & RMA', 'Koko BNPL', 'HP Agreements', 'Promotions', 'Reloads & Cash'] },
  { label: 'Manage', items: ['Finance', 'Staff', 'Payroll', 'Attendance', 'Leaves', 'Documents', 'Branches', 'Reports', 'Settings'] },
];
// Phone bottom tab bar (SRS 10.1 responsive): label -> page
const TABS = [['Home', 'Dashboard'], ['Sale', 'New Sale'], ['Orders', 'Orders'], ['Repairs', 'Repairs']];

const titleCase = (name = '') => name.replace(/\b\w/g, (c) => c.toUpperCase());
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
const today = () =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date()).toUpperCase();

/** /: guests get the public site (rendered on the server and passed in as site), logged-in users the dashboard. */
export default function HomeGate({ site }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    // /?site=1 lets a logged-in owner view the public customer site (the dashboard logo links here)
    if (!hasSession() || new URLSearchParams(window.location.search).has('site')) return;
    setLoading(true);
    let leaving = false; // keep the spinner up while an owner/manager is sent to /admin, so the public site doesn't flash
    getAuthProfile()
      .then(({ data }) => {
        // Owners and managers work in the admin dashboard (managers see only their permitted sections); other staff keep this view.
        var home = HOME_BY_ROLE[data.role?.key];
        if (home) {
          leaving = true;
          router.replace(home);
        } else setUser(data);
      })
      .catch(clearSession)
      .finally(() => {
        if (!leaving) setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <main className={styles.loading}>
        <span className={styles.spinner} />
        Loading your shop
      </main>
    );
  }

  if (!user) return site;

  return (
    <Dashboard
      user={user}
      onLogout={() => {
        logoutUser().catch(() => {});
        setUser(null);
      }}
    />
  );
}

function Dashboard({ user, onLogout }) {
  // Each role only sees the sections its permissions allow (the server enforces the same grid).
  const allowed = (item) => can(user, MENU_PERMISSION[item] || 'dashboard.view');
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length);
  const tabs = TABS.filter(([, target]) => allowed(target));
  const [page, setPage] = useState(() => nav[0]?.items[0] || 'Dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [dbOnline, setDbOnline] = useState(null);
  const firstName = titleCase(user.name?.split(' ')[0] || '');

  useEffect(() => {
    checkHealth()
      .then((h) => setDbOnline(h.database.readyState === 1))
      .catch(() => setDbOnline(false));
  }, []);

  const go = (p) => {
    setPage(p);
    setMenuOpen(false);
  };

  return (
    <div className={styles.app}>
      <aside className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ''}`}>
        <span className={styles.logo}>CELLIVO</span>
        <nav aria-label="Main">
          {nav.map((group, i) => (
            <div key={i} className={styles.navGroup}>
              {group.label && <span className={styles.navLabel}>{group.label}</span>}
              {group.items.map((item) => (
                <button
                  key={item}
                  className={item === page ? styles.navActive : styles.navItem}
                  aria-current={item === page ? 'page' : undefined}
                  onClick={() => go(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className={styles.sidebarFoot}>
          <span className={styles.status}>
            <span className={dbOnline ? styles.dotOk : styles.dotBad} />
            {dbOnline === null ? 'Checking…' : dbOnline ? 'All systems normal' : 'Server unavailable'}
          </span>
          <button className={styles.secondary} onClick={onLogout}>Log out</button>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.topbar}>
          <div>
            <p className={styles.context}>{user.shopName || 'My shop'} · Main Branch</p>
            <h1 className={styles.pageTitle}>{page}</h1>
          </div>
          <div className={styles.topActions}>
            <NotificationBell />
            <span className={styles.pill}>Main Branch</span>
            <span className={styles.avatar} title={`${titleCase(user.name)} · ${user.role?.name ?? ''}`}>
              {firstName[0]}
            </span>
            <Link className={styles.pill} href="/orders">Orders</Link>
            <Link className={styles.pill} href="/delivery">Delivery</Link>
            <Link className={styles.pill} href="/warranty">Warranty</Link>
            <Link className={styles.pill} href="/koko">Koko</Link>
            <Link className={styles.pill} href="/hp">HP Credit</Link>
            <Link className={styles.pill} href="/promotions">Promotions</Link>
            <Link className={styles.pill} href="/reloads">Reloads</Link>
            <Link className={styles.pill} href="/staff">Staff</Link>
            <Link className={styles.pill} href="/payroll">Payroll</Link>
            <Link className={styles.pill} href="/attendance">Attendance</Link>
            <Link className={styles.pill} href="/leaves">Leaves</Link>
            <Link className={styles.pill} href="/documents">Documents</Link>
            <Link className={styles.pill} href="/pos/settings">POS Settings</Link>
            {can(user, 'repairs.view') && <Link className={styles.pill} href="/repairs">Repairs</Link>}
            {can(user, 'inventory.view') && <Link className={styles.pill} href="/inventory">Inventory</Link>}
            {can(user, 'purchases.view') && <Link className={styles.pill} href="/purchasing">Purchasing</Link>}
            {can(user, 'pos.view') && <Link className={styles.pill} href="/pos">POS Register</Link>}
            {user.role.key === 'owner' && <Link className={styles.pill} href="/billing">Billing</Link>}
            <a className={styles.pill} href="https://support.cellivo.com" target="_blank" rel="noreferrer">Support</a>
          </div>
        </header>

        {page === 'Dashboard' ? (
          <DashboardOverview user={user} />
        ) : page === 'Staff' ? (
          <article className={styles.card}>
            <h3>Staff & Team Management</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage team profiles, effective-dated salary revisions, branch transfers, encrypted private HR data, and POS security PINs.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/staff">Open Staff Directory →</Link>
            </div>
          </article>
        ) : page === 'Payroll' ? (
          <article className={styles.card}>
            <h3>Payroll & Advances</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage monthly payroll runs, maker-checker approvals, automated payslips, salary advance recoveries, and sales commission clawbacks.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/payroll">Open Payroll Management →</Link>
            </div>
          </article>
        ) : page === 'Attendance' ? (
          <article className={styles.card}>
            <h3>Attendance & Shift Tracking</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage kiosk/mobile time tracking, overnight shifts, split shifts, grace periods, rounding rules, and audit corrections.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/attendance">Open Attendance Tracking →</Link>
            </div>
          </article>
        ) : page === 'Leaves' ? (
          <article className={styles.card}>
            <h3>Leave Management</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage double-entry leave balances, policy assignments, leave applications, manager approvals, and team calendar.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/leaves">Open Leave Management →</Link>
            </div>
          </article>
        ) : page === 'Documents' ? (
          <article className={styles.card}>
            <h3>HR Document Templates & Records</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Issue standardized appointment letters, contracts, and salary revisions with automated merge fields and immutable snapshot archives.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/documents">Open Document Center →</Link>
            </div>
          </article>
        ) : page === 'Inventory' ? (
          <article className={styles.card}>
            <h3>Inventory Management</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage products, barcode generation & label printing, IMEI serial tracking, stock counts, and branch transfers.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/inventory">Open Inventory Management →</Link>
            </div>
          </article>
        ) : page === 'Purchases' ? (
          <article className={styles.card}>
            <h3>Purchasing & Suppliers</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage suppliers, purchase orders, goods received notes (GRN), bills ageing, payments, and purchase returns.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/purchasing">Open Purchasing Management →</Link>
            </div>
          </article>
        ) : page === 'Orders' ? (
          <article className={styles.card}>
            <h3>Sales & Orders Workspace</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Unified order fulfillment across web storefront and POS, status transitions, invoice generation, and CSV exports.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/orders">Open Orders Workspace →</Link>
            </div>
          </article>
        ) : page === 'Delivery' ? (
          <article className={styles.card}>
            <h3>Delivery Dispatch Board</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Manage in-house and courier deliveries, driver assignments, proof of delivery, and COD handover settlement.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/delivery">Open Delivery Board →</Link>
            </div>
          </article>
        ) : page === 'Koko BNPL' ? (
          <article className={styles.card}>
            <h3>Koko BNPL Settlement</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Reconcile Koko merchant bank deposits, verify 6.0% MDR provider fees, and clear customer receivables.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/koko">Open Koko Settlements →</Link>
            </div>
          </article>
        ) : page === 'HP Agreements' ? (
          <article className={styles.card}>
            <h3>Hire Purchase & Installment Registry</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Track customer credit agreements, automated installment schedules, debt aging, and collections.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/hp">Open HP Registry →</Link>
            </div>
          </article>
        ) : page == 'Warranty & RMA' ? (
          <article className={styles.card}>
            <h3>Warranty & RMA Center</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              IMEI hardware warranty tracking, public lookup verification, and RMA customer inspection workflow.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/warranty">Open Warranty & RMA →</Link>
            </div>
          </article>
        ) : page === 'Promotions' ? (
          <article className={styles.card}>
            <h3>Promotions, Vouchers & Receipts</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Configure BOGO Buy-X-Get-Y rules, concurrency-safe voucher codes, and Mobixa receipt designer templates.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/promotions">Open Promotions Center →</Link>
            </div>
          </article>
        ) : page === 'Reloads & Cash' ? (
          <article className={styles.card}>
            <h3>Mobile Reloads & Cash Accountability</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Operator denomination sheets, float reconciliation, distributor payments, and cashier shortage payroll recovery.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/reloads">Open Reload Accountability →</Link>
            </div>
          </article>
        ) : page === 'Settings' ? (
          <article className={styles.card}>
            <h3>Commerce & POS Settings</h3>
            <p style={{ marginTop: 8, color: 'var(--secondary)' }}>
              Configure tax rates, payment fee surcharges (Card, Koko BNPL), hire purchase grace days, and immutable versioned config.
            </p>
            <div style={{ marginTop: 20 }}>
              <Link className={styles.primary} href="/pos/settings">Open Commerce Settings →</Link>
            </div>
          </article>
        ) : (
          <article className={styles.card}>
            <h3>{page}</h3>
            <p className={styles.empty}>Select a module to view.</p>
          </article>
        )}
      </main>

      <nav className={styles.tabbar} aria-label="Quick">
        {tabs.map(([label, target]) => (
          <button key={label} className={page === target ? styles.tabActive : ''} onClick={() => go(target)}>
            {label}
          </button>
        ))}
        <button className={menuOpen ? styles.tabActive : ''} onClick={() => setMenuOpen(!menuOpen)}>More</button>
      </nav>
    </div>
  );
}
