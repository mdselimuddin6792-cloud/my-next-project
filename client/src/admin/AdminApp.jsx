import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import '../admin.css';
import { AdminAuthProvider, useAdminAuth } from './auth.jsx';
import AdminLayout from './AdminLayout.jsx';
import Login from './Login.jsx';
import Dashboard from './Dashboard.jsx';
import Orders from './Orders.jsx';
import Restaurants from './Restaurants.jsx';
import Food from './Food.jsx';
import Categories from './Categories.jsx';
import Customers from './Customers.jsx';
import Settings from './Settings.jsx';

function Guard() {
  const { admin, loading } = useAdminAuth();
  if (loading) {
    return (
      <div className="admin-boot">
        <span className="admin-boot-dot" />
        Checking your session…
      </div>
    );
  }
  if (!admin) return <Navigate to="/admin/login" replace />;
  return <Outlet />;
}

export default function AdminApp() {
  return (
    <AdminAuthProvider>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<Guard />}>
          <Route element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="orders" element={<Orders />} />
            <Route path="restaurants" element={<Restaurants />} />
            <Route path="food" element={<Food />} />
            <Route path="categories" element={<Categories />} />
            <Route path="customers" element={<Customers />} />
            <Route path="settings" element={<Settings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AdminAuthProvider>
  );
}
