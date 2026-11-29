import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export const Header = ({ title, children }) => <div className="page-header"><h1>{title}</h1>{children && <p>{children}</p>}</div>;
export const Empty = ({ icon = '📭', children }) => <div className="empty-state glass-card"><div className="ic">{icon}</div>{children}</div>;
export const Loading = () => <div className="shimmer" style={{ height: 160 }} aria-label="Loading" />;
export function State({ load, children }) {
  if (load.error) return <Empty icon="⚠️"><p>{load.error}</p><button className="glass-btn btn-primary" onClick={load.reload}>Try again</button></Empty>;
  if (load.data == null) return <Loading />;
  return children(load.data);
}

const STOCK = { in: ['green', 'In stock'], low: ['yellow', 'Low stock'], out: ['red', 'Out of stock'], none: ['red', 'Not sold here'] };
export const StockBadge = ({ status }) => <span className={`badge badge-${STOCK[status][0]}`}>{STOCK[status][1]}</span>;
export const OpenBadge = ({ open }) => <span className={`badge badge-${open ? 'green' : 'red'}`}>{open ? '🟢 Open' : '🔴 Closed'}</span>;

const COLORS = { Pending: 'yellow', Confirmed: 'blue', Ready: 'green', Completed: 'blue', Rejected: 'red', Cancelled: 'red', Expired: 'red' };
export const StatusBadge = ({ status }) => <span className={`badge badge-${COLORS[status]}`}>{status === 'Ready' ? 'Ready for pickup' : status}</span>;

export const Switch = ({ on, onChange, label }) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;

export function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((new Date(until) - now) / 1000));
  return <span className="badge badge-yellow" data-testid="countdown">⏳ {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>;
}

export const rupees = (n) => `₹${Number(n).toFixed(2)}`;
export const when = (iso) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const hoursText = (s) => (s.opens === 0 && s.closes === 1440 ? 'Open 24 hours' : `${clock(s.opens)} – ${clock(s.closes)}`);
export const directionsUrl = (s) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;

export const BackLink = ({ to, children }) => <p><Link className="link" to={to}>← {children}</Link></p>;
export const ACTIVE = ['Pending', 'Confirmed', 'Ready'];
