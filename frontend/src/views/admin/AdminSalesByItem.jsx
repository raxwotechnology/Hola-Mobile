'use client';

import { useState, useEffect } from 'react';
import { Smartphone, Package } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import { getFinancialDashboard } from '../../services/api';
import { adminNavGroups } from './adminNavItems';
import { getFilteredManagerNavGroups } from '../storeOwner/managerNavItems';
import useAuthStore from '../../store/authStore';
import useAdminStoreStore from '../../store/adminStoreStore';

const today = new Date().toLocaleDateString('en-CA');

const ItemTable = ({ title, icon: Icon, rows }) => {
  const sorted = [...rows].sort((a, b) => b.revenue - a.revenue);
  const topRevenue = sorted[0]?.revenue || 0;
  return (
    <div className="ds-card">
      <div className="ds-card-header">
        <h3 className="ds-card-title flex items-center gap-2" style={{ color: '#1c2954' }}>
          <span className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: '#eef2ff', color: '#3454d1', border: '1px solid #e3e9fd' }}><Icon size={16} /></span>
          {title}
        </h3>
        <span className="ds-badge ds-badge-slate">{rows.length} item{rows.length === 1 ? '' : 's'}</span>
      </div>
      <div className="ds-card-body p-0">
        <div className="ds-table-wrap" style={{ overflowX: 'visible' }}>
          <table className="ds-table" style={{ width: '100%' }}>
            <thead><tr><th>Item</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Revenue</th></tr></thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.name}>
                  <td>
                    <div style={{ fontWeight: 600, color: '#1c2954' }}>{r.name}</div>
                    <div style={{ height: 4, borderRadius: 4, background: '#eef2ff', marginTop: 6, maxWidth: 220 }}>
                      <div style={{ height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, #445ee4, #1c2954)', width: `${topRevenue > 0 ? (r.revenue / topRevenue) * 100 : 0}%` }} />
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{r.quantity}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#3454d1', whiteSpace: 'nowrap' }}>Rs. {r.revenue.toLocaleString()}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan="3">
                  <div className="ds-empty">
                    <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: '#eef2ff', color: '#445ee4', border: '1px solid #e3e9fd' }}><Icon size={26} strokeWidth={1.5} /></div>
                    <div className="ds-empty-title">Nothing sold in this period</div>
                    <p className="ds-empty-desc">Try another day, month or year.</p>
                  </div>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const AdminSalesByItem = () => {
  const { user } = useAuthStore();
  const navItems = user.role === 'manager' ? getFilteredManagerNavGroups(user) : adminNavGroups;
  const { selectedStoreId } = useAdminStoreStore();
  const [mode, setMode] = useState('day'); // day | month | year | all
  const [pick, setPick] = useState({ day: today, month: today.slice(0, 7), year: today.slice(0, 4) });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  let from = '', to = '';
  if (mode === 'day' && pick.day) from = to = pick.day;
  if (mode === 'month' && pick.month) {
    const [y, m] = pick.month.split('-').map(Number);
    from = `${pick.month}-01`;
    to = `${pick.month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  }
  if (mode === 'year' && /^\d{4}$/.test(pick.year)) { from = `${pick.year}-01-01`; to = `${pick.year}-12-31`; }

  useEffect(() => {
    setLoading(true);
    getFinancialDashboard({
      storeId: selectedStoreId !== 'all' ? selectedStoreId : undefined,
      startDate: from ? new Date(from + 'T00:00:00').toISOString() : undefined,
      endDate: to ? new Date(to + 'T23:59:59.999').toISOString() : undefined,
    })
      .then((res) => setItemsres.data.soldItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout navItems={navItems} title="Sales by Item">
      <div className="ds-page">
        <div className="ds-page-header">
          <div className="ds-page-header-left">
            <div className="ds-page-header-icon"><Smartphone size={20} strokeWidth={1.75} /></div>
            <div>
              <h1 className="ds-page-title">Sales by Item</h1>
              <p className="ds-page-subtitle">Which phones and accessories were sold, by day, month or year</p>
            </div>
          </div>
          <div className="ds-page-header-right" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="ds-select" style={{ width: 'auto' }}>
              <option value="day">Day</option>
              <option value="month">Month</option>
              <option value="year">Year</option>
              <option value="all">All time</option>
            </select>
            {mode === 'day' && <input type="date" value={pick.day} onChange={(e) => setPick({ ...pick, day: e.target.value })} className="ds-input" style={{ width: 'auto' }} />}
            {mode === 'month' && <input type="month" value={pick.month} onChange={(e) => setPick({ ...pick, month: e.target.value })} className="ds-input" style={{ width: 'auto' }} />}
            {mode === 'year' && <input type="number" min="2000" max="2100" value={pick.year} onChange={(e) => setPick({ ...pick, year: e.target.value })} className="ds-input" style={{ width: '6rem' }} />}
          </div>
        </div>

        {!loading && (
          <div className="ds-stats ds-stats-4">
            <div className="ds-stat">
              <div className="ds-stat-top">
                <div className="ds-stat-icon" style={{ background: '#f5f7fb', color: '#1c2954' }}><Smartphone size={18} /></div>
                <span className="ds-stat-change neu">Phones</span>
              </div>
              <div className="ds-stat-bottom">
                <p className="ds-stat-label">Phones Sold</p>
                <p className="ds-stat-value" style={{ color: '#1c2954' }}>{items.filter((r) => r.segment === 'mobiles').reduce((n, r) => n + r.quantity, 0)}</p>
              </div>
            </div>
            <div className="ds-stat">
              <div className="ds-stat-top">
                <div className="ds-stat-icon" style={{ background: '#f5f7fb', color: '#1c2954' }}><Package size={18} /></div>
                <span className="ds-stat-change neu">Items</span>
              </div>
              <div className="ds-stat-bottom">
                <p className="ds-stat-label">Accessories Sold</p>
                <p className="ds-stat-value" style={{ color: '#1c2954' }}>{items.filter((r) => r.segment !== 'mobiles').reduce((n, r) => n + r.quantity, 0)}</p>
              </div>
            </div>
            <div className="ds-stat">
              <div className="ds-stat-top">
                <div className="ds-stat-icon" style={{ background: '#eef2ff', color: '#3454d1' }}><Smartphone size={18} /></div>
                <span className="ds-stat-change neu">Revenue</span>
              </div>
              <div className="ds-stat-bottom">
                <p className="ds-stat-label">Phone Revenue</p>
                <p className="ds-stat-value" style={{ color: '#3454d1' }}>Rs. {items.filter((r) => r.segment === 'mobiles').reduce((n, r) => n + r.revenue, 0).toLocaleString()}</p>
              </div>
            </div>
            <div className="ds-stat">
              <div className="ds-stat-top">
                <div className="ds-stat-icon" style={{ background: '#eef2ff', color: '#3454d1' }}><Package size={18} /></div>
                <span className="ds-stat-change neu">Revenue</span>
              </div>
              <div className="ds-stat-bottom">
                <p className="ds-stat-label">Accessory Revenue</p>
                <p className="ds-stat-value" style={{ color: '#3454d1' }}>Rs. {items.filter((r) => r.segment !== 'mobiles').reduce((n, r) => n + r.revenue, 0).toLocaleString()}</p>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="ds-loading"><div className="ds-spinner" /></div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-6">
            <ItemTable title="Mobile Phones Sold" icon={Smartphone} rows={items.filter((r) => r.segment === 'mobiles')} />
            <ItemTable title="Accessories & Other Sold" icon={Package} rows={items.filter((r) => r.segment !== 'mobiles')} />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AdminSalesByItem;
