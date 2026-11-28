import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CartProvider } from './cart.jsx';
import { SettingsProvider } from './settings.jsx';
import { ToastProvider } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Restaurant from './pages/Restaurant.jsx';
import Cart from './pages/Cart.jsx';
import Order from './pages/Order.jsx';
import Orders from './pages/Orders.jsx';

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

export default function App() {
  return (
    <SettingsProvider>
      <ToastProvider>
        <CartProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/restaurant/:id" element={<Restaurant />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/order/:orderNumber" element={<Order />} />
            <Route
              path="/admin/*"
              element={
                <Suspense fallback={<div className="admin-boot">Loading admin…</div>}>
                  <AdminApp />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CartProvider>
      </ToastProvider>
    </SettingsProvider>
  );
}
