'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  AppHeader,
  Button,
  Alert,
  Card,
  Field,
  Spinner,
  Table,
} from '../../components/ui';
import AccessDenied from '../../components/AccessDenied';
import { listOrders, getOrder, transitionOrder, invoiceOrder } from '../../lib/api';
import styles from '../staff/staff.module.css';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await listOrders({ status: filterStatus || undefined });
      setorders(res.items || []);
    } catch (err) {
      if (err.status === 403) setIsAccessDenied(true);
      else setError(err.message || 'Failed to load orders.');
    }
  };

  useEffect(() => {
    let ignore = false;
    listOrders({ status: filterStatus || undefined })
      .then((res) => {
        if (!ignore) {
          setOrdersres.items;
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!ignore) {
          if (err.status === 403) setIsAccessDenied(true);
          else setError(err.message || 'Failed to load orders.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [filterStatus]);

  const viewDetail = async (id) => {
    try {
      setDetailLoading(true);
      const res = await getOrder(id);
      setSelectedOrder(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load order details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleTransition = async (status) => {
    if (!selectedOrder) return;
    try {
      await transitionOrder(selectedOrder._id, status);
      setSuccess(`Order marked as ${status}`);
      viewDetail(selectedOrder._id);
      fetchOrders();
    } catch (err) {
      setError(err.message || 'Failed to transition order status');
    }
  };

  const handleInvoice = async () => {
    if (!selectedOrder) return;
    try {
      await invoiceOrder(selectedOrder._id, [{ method: 'cash', amountCents: selectedOrder.grandTotalCents }]);
      setSuccess('Invoice generated successfully');
      viewDetail(selectedOrder._id);
      fetchOrders();
    } catch (err) {
      setError(err.message || 'Failed to invoice order');
    }
  };

  const handleWhatsAppShare = () => {
    if (!selectedOrder) return;
    const phone = selectedOrder.customerSnapshot?.phone?.replace(/\D/g, '') || '';
    if (!phone) {
      setError('Recipient phone number is missing from this order.');
      return;
    }
    const formattedPhone = phone.startsWith('0') ? '94' + phone.slice(1) : phone;
    const confirmed = window.confirm(
      `Send invoice summary for Order ${selectedOrder.orderNumber} to +${formattedPhone} via WhatsApp?`
    );
    if (!confirmed) return;
    const msg = encodeURIComponent(
      `Hello ${selectedOrder.customerSnapshot?.name || 'Customer'},\nYour Cellivo order ${selectedOrder.orderNumber} has been confirmed.\nTotal: Rs ${(selectedOrder.grandTotalCents / 100).toLocaleString()}\nStatus: ${selectedOrder.status}\nThank you for choosing Cellivo!`
    );
    window.open(`https://wa.me/${formattedPhone}?text=${msg}`, '_blank');
  };

  const exportCsv = () => {
    if (!orders || orders.length === 0) return;
    const header = ['Order Number', 'Source', 'Status', 'Payment Status', 'Customer', 'Items', 'Total (Rs)'];
    const rows = orders.map((o) => [
      o.orderNumber,
      o.source,
      o.status,
      o.paymentStatus,
      o.customerSnapshot?.name || 'Customer',
      o.lines?.length || 0,
      (o.grandTotalCents / 100).toFixed(2),
    ]);
    var csvContent = 'data:text/csv;charset=utf-8,' + [header.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `orders_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isAccessDenied) {
    return <AccessDenied message="You do not have permission to view sales orders." />;
  }

  return (
    <div className={styles.container}>
      <AppHeader
        title="Sales & Orders Workspace"
        subtitle="Unified order fulfillment and status management across web and POS"
        actions={
          <div style={{ display: 'flex', gap: 10 }}>
            <Button variant="secondary" onClick={exportCsv} disabled={orders.length === 0}>
              Export CSV
            </Button>
            <Link href="/pos">
              <Button variant="primary">+ New POS Sale</Button>
            </Link>
          </div>
        }
      />

      {error && <Alert type="danger" message={error} />}
      {success && <Alert type="success" message={success} />}

      <div style={{ marginTop: 20, display: 'flex', gap: 12, alignItems: 'center' }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: '#475467' }}>Filter Status:</label>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d0d5dd' }}
        >
          <option value="">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="allocated">Allocated</option>
          <option value="dispatched">Dispatched</option>
          <option value="delivered">Delivered</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div style={{ marginTop: 20 }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: 10, color: '#667085' }}>Loading orders...</p>
          </div>
        ) : orders.length === 0 ? (
          <Card>
            <div style={{ padding: 40, textAlign: 'center', color: '#667085' }}>
              <h4>No orders found</h4>
              <p>There are no sales orders matching your filter criteria.</p>
            </div>
          </Card>
        ) : (
          <Card>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #eaecf0', color: '#475467' }}>
                  <th style={{ padding: '12px 16px' }}>Order #</th>
                  <th style={{ padding: '12px 16px' }}>Source</th>
                  <th style={{ padding: '12px 16px' }}>Customer</th>
                  <th style={{ padding: '12px 16px' }}>Delivery</th>
                  <th style={{ padding: '12px 16px' }}>Total</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Payment</th>
                  <th style={{ padding: '12px 16px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o._id} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{o.orderNumber}</td>
                    <td style={{ padding: '12px 16px', textTransform: 'uppercase', fontSize: 12 }}>{o.source}</td>
                    <td style={{ padding: '12px 16px' }}>{o.customerSnapshot?.name || 'Walk-in'}</td>
                    <td style={{ padding: '12px 16px', textTransform: 'capitalize' }}>{o.deliveryType?.replace('_', ' ')}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>Rs {(o.grandTotalCents / 100).toLocaleString()}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          padding: '4px 8px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: o.status === 'completed' || o.status === 'delivered' ? '#ecfdf3' : '#eff8ff',
                          color: o.status === 'completed' || o.status === 'delivered' ? '#027a48' : '#175cd3',
                        }}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          padding: '4px 8px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: o.paymentStatus === 'paid' ? '#ecfdf3' : '#fef3f2',
                          color: o.paymentStatus === 'paid' ? '#027a48' : '#b42318',
                        }}
                      >
                        {o.paymentStatus}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <button
                        onClick={() => viewDetail(o._id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#445EE4',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        View Detail →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div style={{ background: '#fff', borderRadius: 16, width: 650, maxWidth: '90%', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Order {selectedOrder.orderNumber}</h3>
              <button onClick={() => setSelectedOrder(null)} style={{ border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer' }}>
                ✕
              </button>
            </div>

            <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13, background: '#f9fafb', padding: 12, borderRadius: 8 }}>
              <div><strong>Customer:</strong> {selectedOrder.customerSnapshot?.name}</div>
              <div><strong>Phone:</strong> {selectedOrder.customerSnapshot?.phone || 'N/A'}</div>
              <div><strong>Delivery Type:</strong> {selectedOrder.deliveryType}</div>
              <div><strong>Payment Status:</strong> {selectedOrder.paymentStatus}</div>
              <div><strong>Fulfillment Status:</strong> {selectedOrder.status}</div>
              <div><strong>Invoice:</strong> {selectedOrder.invoiceId ? 'Generated' : 'Not Invoiced'}</div>
            </div>

            <h4 style={{ marginTop: 20 }}>Order Items</h4>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #eaecf0' }}>
                  <th style={{ padding: 8, textAlign: 'left' }}>Item</th>
                  <th style={{ padding: 8, textAlign: 'center' }}>Qty</th>
                  <th style={{ padding: 8, textAlign: 'right' }}>Price</th>
                  <th style={{ padding: 8, textAlign: 'right' }}>Discount</th>
                  <th style={{ padding: 8, textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {selectedOrder.lines?.map((line, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f2f4f7' }}>
                    <td style={{ padding: 8 }}>{line.name}</td>
                    <td style={{ padding: 8, textAlign: 'center' }}>{line.qty}</td>
                    <td style={{ padding: 8, textAlign: 'right' }}>Rs {(line.unitPriceCents / 100).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'right' }}>Rs {(line.discountCents / 100).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'right', fontWeight: 600 }}>Rs {(line.lineTotalCents / 100).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ marginTop: 16, textAlign: 'right', fontSize: 14 }}>
              <div>Subtotal: <strong>Rs {(selectedOrder.subtotalCents / 100).toLocaleString()}</strong></div>
              <div>Total Discount: <strong>Rs {(selectedOrder.discountCents / 100).toLocaleString()}</strong></div>
              <div>Fees / Delivery: <strong>Rs {(selectedOrder.feeCents / 100).toLocaleString()}</strong></div>
              <div style={{ fontSize: 16, marginTop: 4, color: '#445EE4' }}>
                Grand Total: <strong>Rs {(selectedOrder.grandTotalCents / 100).toLocaleString()}</strong>
              </div>
            </div>

            <div style={{ marginTop: 24, display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={handleWhatsAppShare}>
                Share via WhatsApp
              </Button>
              {selectedOrder.invoiceId ? (
                <Link href={`/pos/receipt/${selectedOrder.invoiceId}`} target="_blank">
                  <Button variant="primary">Print / Preview Invoice</Button>
                </Link>
              ) : (
                <Button variant="primary" onClick={handleInvoice}>
                  Generate Invoice
                </Button>
              )}
              {selectedOrder.status === 'confirmed' && (
                <Button variant="secondary" onClick={() => handleTransition('dispatched')}>
                  Dispatch Order
                </Button>
              )}
              {selectedOrder.status === 'dispatched' && (
                <Button variant="secondary" onClick={handleTransition('delivered')}>
                  Mark Delivered
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
