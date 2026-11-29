import { useEffect, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp, AREAS } from '../context.jsx';
import MedicinePicker from './MedicinePicker.jsx';

const CUSTOMER = [['/', '🏠', 'Home', 'Home'], ['/search', '🔍', 'Search Medicine', 'Search'], ['/pharmacies', '📍', 'Nearby Pharmacies', 'Map'],
  ['/prescription', '📸', 'Prescription Scanner', 'Scan'], ['/reservations', '📦', 'My Reservations', 'Orders'], ['/notifications', '🔔', 'Notifications'],
  ['/profile', '👤', 'Profile'], ['/settings', '⚙️', 'Settings'], ['/help', '❓', 'Help & Support']];
const PHARMACY = [['/pharmacy', '🏠', 'Dashboard', 'Home'], ['/pharmacy/inventory', '📦', 'Inventory', 'Stock'], ['/pharmacy/reservations', '📋', 'Reservations', 'Orders'],
  ['/pharmacy/analytics', '📊', 'Analytics', 'Stats'], ['/notifications', '🔔', 'Notifications'], ['/pharmacy/profile', '🏥', 'Pharmacy Profile', 'Profile']];

function LocationPicker() {
  const { place, setPlace, toast } = useApp();
  const gps = () => {
    if (!navigator.geolocation) return toast('This browser cannot share your location.');
    toast('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setPlace({ name: 'My location', lat: p.coords.latitude, lng: p.coords.longitude }); toast('Using your current location'); },
      () => toast('Location was not shared. Choose an area instead.'), { timeout: 10000 });
  };
  return (
    <div className="loc">
      📍
      <select aria-label="Your location" value={place.name} onChange={(e) => {
        if (e.target.value === 'gps') return gps();
        const [lat, lng] = AREAS[e.target.value];
        setPlace({ name: e.target.value, lat, lng });
      }}>
        {place.name === 'My location' && <option>My location</option>}
        {Object.keys(AREAS).map((a) => <option key={a}>{a}</option>)}
        <option value="gps">Use my GPS…</option>
      </select>
    </div>
  );
}

export default function Shell({ children }) {
  const { user, logout, theme, toggleTheme, cart, unread, setTerms } = useApp();
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  const go = useNavigate();
  const isPharmacy = user.role === 'pharmacy';
  const nav = isPharmacy ? PHARMACY : CUSTOMER;
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  const exact = (to) => to === '/' || to === '/pharmacy';

  return (
    <>
      {menu && <div style={{ position: 'fixed', inset: 0, zIndex: 85 }} onClick={() => setMenu(false)} />}
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand"><div className="dot">{isPharmacy ? '🏥' : '💊'}</div> MediFinder</div>
        {nav.map(([to, icon, label]) => <NavLink key={to} to={to} end={exact(to)} className="nav-item"><span className="ic">{icon}</span>{label}</NavLink>)}
        <div className="sidebar-footer">
          {isPharmacy && <p className="muted"><strong>{user.name}</strong><br />Pharmacy account</p>}
          <button className="nav-item" onClick={logout}><span className="ic">🚪</span>Logout</button>
        </div>
      </aside>
      <div className="main-col">
        <div className="topbar">
          <button className="hamburger icon-btn" aria-label="Menu" onClick={() => setMenu(!menu)}>☰</button>
          {!isPharmacy && <LocationPicker />}
          {!isPharmacy && (
            <div className="topbar-search">
              <MedicinePicker id="top-search" placeholder="🔍 Search medicines…" onPick={(m) => { setTerms((t) => (t.some((x) => x.id === m.id) ? t : [...t, { id: m.id, name: m.name }])); go('/search'); }} />
            </div>
          )}
          <div className="topbar-icons">
            <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle dark mode">{theme === 'dark' ? '☀️' : '🌙'}</button>
            {!isPharmacy && <Link className="icon-btn" to="/cart" aria-label="Cart">🛒{cart.length > 0 && <span className="cart-count-badge">{cart.length}</span>}</Link>}
            <Link className="icon-btn" to="/notifications" aria-label={`Notifications, ${unread} unread`}>🔔{unread > 0 && <span className="cart-count-badge">{unread > 9 ? '9+' : unread}</span>}</Link>
            <Link className="icon-btn hide-mobile" to={isPharmacy ? '/pharmacy/profile' : '/profile'} aria-label="Profile">👤</Link>
          </div>
        </div>
        <main className="content">{children}</main>
      </div>
      <nav className="bottom-nav">
        {nav.filter((n) => n[3]).map(([to, icon, , short]) => <NavLink key={to} to={to} end={exact(to)} className="bn-item"><span className="ic">{icon}</span>{short}</NavLink>)}
      </nav>
    </>
  );
}
