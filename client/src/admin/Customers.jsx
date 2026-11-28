import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { formatDateTime, money, timeAgo } from '../settings.jsx';
import { Spinner, StatusBadge, useToast } from '../components/ui.jsx';

export default function Customers() {
  const { push } = useToast();
  const [customers, setCustomers] = useState(null);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState({});
  const [loadingDetail, setLoadingDetail] = useState(false);

  const load = useCallback(async () => {
    const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
    try {
      const data = await api.get(`/api/admin/customers${qs}`);
      setCustomers(data.customers || []);
    } catch (error) {
      push(error.message || 'Could not load customers.', 'error');
      setCustomers([]);
    }
  }, [search, push]);

  useEffect(() => {
    const timer = window.setTimeout(load, search ? 320 : 0);
    return () => window.clearTimeout(timer);
  }, [load, search]);

  const open = async (customer) => {
    if (openId === customer.id) {
      setOpenId(null);
      return;
    }
    setOpenId(customer.id);
    if (detail[customer.id]) return;
    setLoadingDetail(true);
    try {
      const data = await api.get(`/api/admin/customers/${customer.id}`);
      setDetail((prev) => ({ ...prev, [customer.id]: data }));
    } catch (error) {
      push(error.message || 'Could not load this customer.', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="admin-grid">
      <div className="admin-page-head">
        <div>
          <h1>Customers</h1>
          <p className="small muted">Everyone who placed an order, with their addresses.</p>
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={load}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </div>

      <div className="field">
        <input
          className="input"
          placeholder="Search by name or phone"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          inputMode="search"
        />
      </div>

      {customers === null ? (
        <Spinner label="Loading customers" />
      ) : customers.length === 0 ? (
        <div className="empty">
          <Icon name="user" size={32} strokeWidth={1.4} />
          <h3>No customers yet</h3>
          <p className="small">Customer details are saved with the first order.</p>
        </div>
      ) : (
        <div className="panel">
          {customers.map((customer) => {
            const record = detail[customer.id];
            const isOpen = openId === customer.id;
            return (
              <div key={customer.id} className="customer-block">
                <button type="button" className="list-row" onClick={() => open(customer)} aria-expanded={isOpen}>
                  <div className="thumb-sm">
                    <Icon name="user" size={16} />
                  </div>
                  <div className="grow">
                    <div className="name">{customer.name}</div>
                    <div className="tiny muted mono-num">{customer.phone}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="small mono-num">{money(customer.total_spent)} OMR</div>
                    <div className="tiny muted">{customer.orders_count} orders</div>
                  </div>
                </button>

                {isOpen ? (
                  <div className="customer-detail">
                    <div className="kv">
                      <div>
                        <span>Phone</span>
                        <strong className="mono-num">{customer.phone}</strong>
                      </div>
                      <div>
                        <span>Customer since</span>
                        <strong>{formatDateTime(customer.created_at)}</strong>
                      </div>
                      <div>
                        <span>Last order</span>
                        <strong>{customer.last_order_at ? timeAgo(customer.last_order_at) : '—'}</strong>
                      </div>
                    </div>

                    {loadingDetail && !record ? (
                      <p className="small muted">Loading history…</p>
                    ) : null}

                    {record?.addresses?.length ? (
                      <div className="stack-sm">
                        <div className="label">Delivery addresses</div>
                        {record.addresses.map((address) => (
                          <div className="address-line" key={address.id}>
                            <Icon name="location" size={14} />
                            <span className="grow">{address.address_text}</span>
                            {address.label ? <span className="tiny muted">{address.label}</span> : null}
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {record?.orders?.length ? (
                      <div className="stack-sm">
                        <div className="label">Order history</div>
                        {record.orders.map((order) => (
                          <div className="item-line" key={order.id}>
                            <span className="mono-num small">{order.order_number}</span>
                            <span className="grow tiny muted">{formatDateTime(order.created_at)}</span>
                            <span className="mono-num small">{money(order.total)} OMR</span>
                            <StatusBadge status={order.status} label={order.status_label} />
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
