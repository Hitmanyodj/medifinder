import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../context.jsx';
import { useLoad } from '../../hooks.js';
import { Header, State, Empty, StatusBadge, Countdown, BackLink, rupees, when, directionsUrl, ACTIVE } from '../../components/ui.jsx';

export function Cart() {
  const { cart, setCart, toast, bump } = useApp();
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const groups = Object.values(cart.reduce((g, c) => { (g[c.storeId] ||= []).push(c); return g; }, {}));
  const same = (a, b) => a.storeId === b.storeId && a.medicineId === b.medicineId;

  async function reserve(items) {
    setBusy(true);
    try {
      const r = await api('/reservations', { method: 'POST', body: { storeId: items[0].storeId, items: items.map(({ medicineId, quantity }) => ({ medicineId, quantity })) } });
      setCart((c) => c.filter((x) => x.storeId !== items[0].storeId));
      bump('reservations');
      toast('Reservation sent');
      go(`/reservations/${r.id}`);
    } catch (e) { toast(e.message); }
    setBusy(false);
  }

  return (
    <>
      <Header title="Your Cart">Review quantities, then send one reservation per pharmacy.</Header>
      {!cart.length && <Empty icon="🛒"><p>Your cart is empty.</p><Link className="glass-btn btn-primary" to="/search">Search medicines</Link></Empty>}
      <div className="stack narrow">
        {groups.map((items) => (
          <div key={items[0].storeId} className="glass-card card" data-testid="cart-group">
            <h3 style={{ marginTop: 0 }}>{items[0].storeName}</h3>
            <div className="stack">
              {items.map((c) => (
                <div key={c.medicineId} className="list-row">
                  <strong className="grow">{c.name}</strong>
                  <select className="input-glass" aria-label={`Quantity of ${c.name}`} value={c.quantity}
                    onChange={(e) => setCart((all) => all.map((x) => (same(x, c) ? { ...x, quantity: +e.target.value } : x)))}>
                    {Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
                  </select>
                  <button className="link" aria-label={`Remove ${c.name}`} onClick={() => setCart((all) => all.filter((x) => !same(x, c)))}>✕</button>
                </div>
              ))}
            </div>
            <button className="glass-btn btn-primary btn-block" style={{ marginTop: 14 }} disabled={busy} onClick={() => reserve(items)}>
              Reserve {items.length} medicine{items.length > 1 ? 's' : ''}
            </button>
          </div>
        ))}
        {cart.length > 0 && <button className="glass-btn btn-ghost" onClick={() => setCart([])}>Clear cart</button>}
      </div>
    </>
  );
}

const TABS = { Active: ACTIVE, Completed: ['Completed'], Cancelled: ['Cancelled', 'Rejected', 'Expired'] };

export function Reservations() {
  const { versions } = useApp();
  const [tab, setTab] = useState('Active');
  const load = useLoad('/reservations', [versions.reservations]);
  return (
    <>
      <Header title="My Reservations">Statuses update live as the pharmacy acts.</Header>
      <div className="tabs" style={{ marginBottom: 20 }}>
        {Object.keys(TABS).map((t) => <button key={t} className={`tab-btn ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <State load={load}>{(all) => {
        const list = all.filter((r) => TABS[tab].includes(r.status));
        if (!list.length) return <Empty icon="📦"><p>No {tab.toLowerCase()} reservations.</p></Empty>;
        return <div className="stack">{list.map((r) => (
          <div key={r.id} className="glass-card card" data-testid="reservation">
            <div className="flex-between"><StatusBadge status={r.status} /><span className="muted">{when(r.createdAt)}</span></div>
            <h3>{r.storeName}</h3>
            <p className="muted">{r.code} · {r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
            <Link className="glass-btn btn-secondary btn-sm" to={`/reservations/${r.id}`}>View details</Link>
          </div>
        ))}</div>;
      }}</State>
    </>
  );
}

export function ReservationDetails() {
  const { id } = useParams();
  const { versions, toast, bump } = useApp();
  const load = useLoad('/reservations', [versions.reservations]);
  const stores = useLoad('/stores');
  async function cancel() {
    if (!window.confirm('Cancel this reservation?')) return;
    try { await api(`/reservations/${id}/cancel`, { method: 'POST' }); toast('Reservation cancelled'); bump('reservations'); }
    catch (e) { toast(e.message); }
  }
  return (
    <>
      <BackLink to="/reservations">My reservations</BackLink>
      <State load={load}>{(all) => {
        const r = all.find((x) => x.id === Number(id));
        if (!r) return <Empty icon="🔎"><p>Reservation not found.</p></Empty>;
        const store = stores.data?.find((s) => s.id === r.storeId);
        const active = ACTIVE.includes(r.status);
        return (
          <div className="glass-card card narrow stack">
            <div className="flex-between"><h2 style={{ margin: 0 }}>{r.code}</h2><StatusBadge status={r.status} /></div>
            <p className="muted">{r.storeName} · placed {when(r.createdAt)}</p>
            {active && <div className="flex-between"><strong>Hold expires in</strong><Countdown until={r.expiresAt} /></div>}
            {r.status === 'Pending' && <p className="muted">Waiting for the pharmacy to confirm. Please do not travel yet.</p>}
            <div className="divider" />
            {r.items.map((i) => <div key={i.medicineId} className="flex-between"><span>{i.name} × {i.quantity}</span><strong>{rupees(i.price * i.quantity)}</strong></div>)}
            <div className="flex-between"><strong>Total (pay at pharmacy)</strong><strong>{rupees(r.total)}</strong></div>
            {r.items.some((i) => i.prescriptionType === 'Prescription') && <div><span className="badge badge-yellow">Bring your original prescription</span></div>}
            {active && <p className="muted">Show the code <strong>{r.code}</strong> at the counter.</p>}
            {active && store && <a className="glass-btn btn-primary btn-block" href={directionsUrl(store)} target="_blank" rel="noreferrer">Get Directions</a>}
            {active && <button className="glass-btn btn-danger btn-block" onClick={cancel}>Cancel reservation</button>}
          </div>
        );
      }}</State>
    </>
  );
}
