import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { api } from '../api.js';
import { money, STATUS_META, timeAgo } from '../settings.jsx';
import { StatusBadge, useToast } from '../components/ui.jsx';

export default function Dashboard() {
  const { push } = useToast();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/stats');
      setStats(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load the dashboard.');
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 25000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (error) {
    return (
      <div className="notice danger">
        <Icon name="alert" size={15} /> {error}
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="admin-grid stats">
        {[0, 1, 2, 3].map((key) => (
          <div className="skeleton" key={key} style={{ height: 78 }} />
        ))}
      </div>
    );
  }

  const counts = stats.status_counts || {};

  return (
    <div className="admin-grid">
      <div className="admin-grid stats">
        <div className="stat-card">
          <div className="label">New orders</div>
          <div className="value">{counts.NEW || 0}</div>
          <div className="tiny muted">Waiting for your call</div>
        </div>
        <div className="stat-card">
          <div className="label">Active</div>
          <div className="value">{stats.active_orders}</div>
          <div className="tiny muted">In progress now</div>
        </div>
        <div className="stat-card">
          <div className="label">Today</div>
          <div className="value">{stats.today_orders}</div>
          <div className="tiny muted">{money(stats.today_revenue)} OMR today</div>
        </div>
        <div className="stat-card">
          <div className="label">Delivered revenue</div>
          <div className="value">{money(stats.total_revenue)}</div>
          <div className="tiny muted">{stats.total_orders} orders all time</div>
        </div>
        <div className="stat-card">
          <div className="label">Paid</div>
          <div className="value paid-text">{money(stats.payments?.paid_amount)}</div>
          <div className="tiny muted">{stats.payments?.paid_orders || 0} orders paid</div>
        </div>
        <div className="stat-card">
          <div className="label">Unpaid</div>
          <div className="value unpaid-text">{stats.payments?.unpaid_orders || 0}</div>
          <div className="tiny muted">{stats.payments?.cash_pending || 0} cash on delivery</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Order pipeline</h2>
          <Link to="/admin/orders" className="link-btn">
            Manage orders <Icon name="arrow" size={13} />
          </Link>
        </div>
        <div className="panel-body">
          <div className="pipeline">
            {Object.keys(STATUS_META).map((status) => (
              <Link key={status} to={`/admin/orders?status=${status}`} className={`pipeline-item ${status}`}>
                <span className="pipeline-count">{counts[status] || 0}</span>
                <span className="pipeline-label">{STATUS_META[status].label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="admin-grid two">
        <div className="panel">
          <div className="panel-head">
            <h2>Latest orders</h2>
            <Link to="/admin/orders" className="link-btn">
              See all
            </Link>
          </div>
          {stats.recent_orders?.length ? (
            stats.recent_orders.map((order) => (
              <Link className="list-row" key={order.id} to={`/admin/orders?q=${order.order_number}`}>
                <div className="grow">
                  <div className="name">{order.order_number}</div>
                  <div className="tiny muted">
                    {order.customer_name} · {timeAgo(order.created_at)}
                  </div>
                </div>
                <div className="mono-num small">{money(order.total)} OMR</div>
                <StatusBadge status={order.status} label={order.status_label} />
              </Link>
            ))
          ) : (
            <div className="panel-body small muted">No orders yet. Share your customer app link to start selling.</div>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Your catalogue</h2>
          </div>
          <div className="panel-body admin-grid two">
            <Link className="mini-tile" to="/admin/restaurants">
              <Icon name="store" size={18} />
              <strong>{stats.counts.restaurants}</strong>
              <span>Restaurants</span>
            </Link>
            <Link className="mini-tile" to="/admin/food">
              <Icon name="bowl" size={18} />
              <strong>{stats.counts.food_items}</strong>
              <span>Food items</span>
            </Link>
            <Link className="mini-tile" to="/admin/categories">
              <Icon name="tag" size={18} />
              <strong>{stats.counts.categories}</strong>
              <span>Categories</span>
            </Link>
            <Link className="mini-tile" to="/admin/customers">
              <Icon name="user" size={18} />
              <strong>{stats.counts.customers}</strong>
              <span>Customers</span>
            </Link>
          </div>
          <div className="panel-body" style={{ borderTop: '1px solid var(--line)' }}>
            <div className="row-actions">
              <Link className="btn btn-sm btn-outline" to="/admin/restaurants">
                <Icon name="plus" size={14} /> Add restaurant
              </Link>
              <Link className="btn btn-sm btn-outline" to="/admin/food">
                <Icon name="plus" size={14} /> Add food
              </Link>
              <button type="button" className="btn btn-sm btn-ghost" onClick={load}>
                <Icon name="refresh" size={14} /> Refresh
              </button>
            </div>
          </div>
        </div>
      </div>

      <p className="tiny muted">
        Tip: keep this page open on your phone — new orders update every 20 seconds.
        {stats.status_counts?.NEW ? push(`You have ${stats.status_counts.NEW} new order(s) to accept.`) : null}
      </p>
    </div>
  );
}
