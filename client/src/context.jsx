// App-wide state: login, theme, toasts, cart, location and live updates.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

// Bengaluru areas from the store list (approximate centres)
export const AREAS = {
  'Bengaluru centre': [12.9716, 77.5946], Indiranagar: [12.9784, 77.6408], Jayanagar: [12.925, 77.5938], Whitefield: [12.9698, 77.75],
  Koramangala: [12.9352, 77.6245], Malleshwaram: [13.0031, 77.5643], 'HSR Layout': [12.9116, 77.6389],
};

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());
  const [theme, setTheme] = useState(() => read('mf_theme', 'light'));
  const [message, setMessage] = useState('');
  const [place, setPlaceState] = useState(() => read('mf_place', { name: 'Bengaluru centre', lat: 12.9716, lng: 77.5946 }));
  const [cart, setCart] = useState([]);       // [{storeId, storeName, medicineId, name, quantity}]
  const [terms, setTerms] = useState([]);     // medicines being searched [{id, name}]
  const [versions, setVersions] = useState({ inventory: 0, reservations: 0, notifications: 0 });
  const [unread, setUnread] = useState(0);
  const timer = useRef();

  const toast = useCallback((text) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(''), 3200);
  }, []);

  useEffect(() => { document.documentElement.dataset.theme = theme; write('mf_theme', theme); }, [theme]);

  const signIn = useCallback((u, token) => {
    if (token) setToken(token);
    setCart(read(`mf_cart_${u.id}`, []));
    setTerms(read(`mf_terms_${u.id}`, []));
    setUser(u);
  }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); setCart([]); setTerms([]); setUnread(0); }, []);

  useEffect(() => {
    window.addEventListener('mf-logout', logout);
    if (getToken()) api('/me').then((u) => signIn(u)).catch(() => {}).finally(() => setReady(true));
    return () => window.removeEventListener('mf-logout', logout);
  }, [logout, signIn]);

  useEffect(() => { if (user) { write(`mf_cart_${user.id}`, cart); write(`mf_terms_${user.id}`, terms); } }, [user, cart, terms]);

  const bump = useCallback((key) => setVersions((v) => ({ ...v, [key]: v[key] + 1 })), []);

  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ auth: { token: getToken() } });
    socket.on('inventory', () => bump('inventory'));
    socket.on('reservations', () => bump('reservations'));
    socket.on('notification', (n) => { toast(`${n.title}: ${n.body}`); bump('notifications'); });
    // catch up on anything missed while disconnected
    socket.on('connect', () => { bump('inventory'); bump('reservations'); bump('notifications'); });
    return () => socket.disconnect();
  }, [user?.id, bump, toast]);

  useEffect(() => {
    if (user) api('/notifications').then((list) => setUnread(list.filter((n) => !n.read).length)).catch(() => {});
  }, [user?.id, versions.notifications]);

  const setPlace = (p) => { setPlaceState(p); write('mf_place', p); };

  const addToCart = (store, item) => {
    if (cart.some((c) => c.storeId === store.id && c.medicineId === item.medicineId)) return toast(`${item.name} is already in your cart`);
    setCart((c) => [...c, { storeId: store.id, storeName: store.name, medicineId: item.medicineId, name: item.name, quantity: 1 }]);
    toast(`${item.name} added to cart`);
  };

  const value = {
    user, ready, signIn, logout, setUser, theme, toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    toast, place, setPlace, cart, setCart, addToCart, terms, setTerms, versions, bump, unread, setUnread,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {message && <div className="toast" role="status">{message}</div>}
    </Ctx.Provider>
  );
}
