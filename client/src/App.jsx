import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context.jsx';
import Shell from './components/Shell.jsx';
import { Empty, Loading } from './components/ui.jsx';
import Auth from './pages/Auth.jsx';
import Home from './pages/customer/Home.jsx';
import Search from './pages/customer/Search.jsx';
import { Pharmacies, PharmacyDetails } from './pages/customer/Stores.jsx';
import { Cart, Reservations, ReservationDetails } from './pages/customer/Reservations.jsx';
import Prescription from './pages/customer/Prescription.jsx';
import { Profile, Settings, Notifications, Help } from './pages/Account.jsx';
import { Dashboard, Inventory, Orders, Analytics, PharmacyProfile } from './pages/pharmacy/Pharmacy.jsx';

const CUSTOMER = [['/', Home], ['/search', Search], ['/pharmacies', Pharmacies], ['/pharmacies/:id', PharmacyDetails], ['/cart', Cart],
  ['/prescription', Prescription], ['/reservations', Reservations], ['/reservations/:id', ReservationDetails], ['/profile', Profile], ['/settings', Settings], ['/help', Help]];
const PHARMACY = [['/pharmacy', Dashboard], ['/pharmacy/inventory', Inventory], ['/pharmacy/reservations', Orders], ['/pharmacy/analytics', Analytics], ['/pharmacy/profile', PharmacyProfile]];

export default function App() {
  const { user, ready } = useApp();
  if (!ready) return <div className="main-col content"><Loading /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Auth key="l" mode="login" />} />
        <Route path="/register" element={<Auth key="r" mode="register" />} />
        <Route path="/pharmacy/login" element={<Auth key="p" mode="pharmacy" />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  const home = user.role === 'pharmacy' ? '/pharmacy' : '/';
  const mine = user.role === 'pharmacy' ? PHARMACY : CUSTOMER;
  const theirs = user.role === 'pharmacy' ? CUSTOMER : PHARMACY;
  return (
    <Shell>
      <Routes>
        {mine.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
        <Route path="/notifications" element={<Notifications />} />
        {['/login', '/register', '/pharmacy/login'].map((p) => <Route key={p} path={p} element={<Navigate to={home} replace />} />)}
        {theirs.filter(([p]) => p !== '/').map(([p]) => <Route key={p} path={p} element={<Navigate to={home} replace />} />)}
        {user.role === 'pharmacy' && <Route path="/" element={<Navigate to="/pharmacy" replace />} />}
        <Route path="*" element={<Empty icon="🔎"><p>Page not found.</p></Empty>} />
      </Routes>
    </Shell>
  );
}
