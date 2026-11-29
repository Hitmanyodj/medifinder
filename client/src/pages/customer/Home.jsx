import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../../context.jsx';
import { useLoad } from '../../hooks.js';
import { State, OpenBadge, StatusBadge, ACTIVE } from '../../components/ui.jsx';
import MapView from '../../components/MapView.jsx';

export default function Home() {
  const { place, versions, user } = useApp();
  const go = useNavigate();
  const stores = useLoad(`/stores?lat=${place.lat}&lng=${place.lng}`, [versions.inventory]);
  const reservations = useLoad('/reservations', [versions.reservations]);

  return (
    <>
      <div className="glass-card glass-strong" style={{ padding: 30, marginBottom: 22 }}>
        <p className="muted">Hello, {user.name}</p>
        <h1 style={{ margin: '4px 0 10px' }}>Find Medicines. Anywhere. Anytime.</h1>
        <p className="muted">Search nearby pharmacies or scan your prescription and find the best match.</p>
        <div className="wrap">
          <Link className="glass-btn btn-primary" to="/search">🔍 Search Medicine</Link>
          <Link className="glass-btn btn-secondary" to="/prescription">📸 Scan Prescription</Link>
        </div>
      </div>
      <div className="two-col">
        <div className="glass-card card">
          <div className="flex-between"><h3>Nearby Pharmacies</h3><Link className="link" to="/pharmacies">See all →</Link></div>
          <State load={stores}>{(list) => (
            <div className="stack">
              {list.slice(0, 3).map((s) => (
                <Link key={s.id} className="list-row" to={`/pharmacies/${s.id}`}>
                  <div className="grow"><strong>{s.name}</strong><div className="muted">{s.area} · {s.distanceKm} km · {s.inStockCount} medicines in stock</div></div>
                  <OpenBadge open={s.open} />
                </Link>
              ))}
            </div>
          )}</State>
        </div>
        <div className="stack">
          <div className="glass-card card">
            <h3>Map</h3>
            <MapView stores={stores.data || []} me={place} height={220} onSelect={(s) => go(`/pharmacies/${s.id}`)} />
          </div>
          <div className="glass-card card">
            <h3>Active Reservations</h3>
            <State load={reservations}>{(list) => {
              const active = list.filter((r) => ACTIVE.includes(r.status));
              if (!active.length) return <p className="muted">You have no active reservations.</p>;
              return <div className="stack">{active.slice(0, 3).map((r) => (
                <Link key={r.id} className="list-row" to={`/reservations/${r.id}`}>
                  <div className="grow"><strong>{r.code} — {r.storeName}</strong><div className="muted">{r.items.length} medicine{r.items.length > 1 ? 's' : ''}</div></div>
                  <StatusBadge status={r.status} />
                </Link>
              ))}</div>;
            }}</State>
          </div>
        </div>
      </div>
    </>
  );
}
