import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../../context.jsx';
import { useLoad } from '../../hooks.js';
import { Header, State, Empty, StockBadge, OpenBadge, BackLink, rupees, when, hoursText, directionsUrl } from '../../components/ui.jsx';
import MapView from '../../components/MapView.jsx';

export function Pharmacies() {
  const { place, versions } = useApp();
  const go = useNavigate();
  const [openOnly, setOpenOnly] = useState(false);
  const load = useLoad(`/stores?lat=${place.lat}&lng=${place.lng}`, [versions.inventory]);
  return (
    <>
      <Header title="Nearby Pharmacies">Sorted by straight-line distance from {place.name}.</Header>
      <p><label className="muted"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open now only</label></p>
      <State load={load}>{(all) => {
        const list = all.filter((s) => !openOnly || s.open);
        return (
          <div className="two-col">
            <div className="stack">
              {list.map((s) => (
                <Link key={s.id} className="glass-card card" to={`/pharmacies/${s.id}`}>
                  <div className="flex-between"><h3 style={{ margin: 0 }}>{s.name}</h3><OpenBadge open={s.open} /></div>
                  <div className="muted">{s.area} · {s.distanceKm} km · {hoursText(s)}</div>
                </Link>
              ))}
            </div>
            <div className="glass-card card"><MapView stores={list} me={place} height={480} onSelect={(s) => go(`/pharmacies/${s.id}`)} /></div>
          </div>
        );
      }}</State>
    </>
  );
}

export function PharmacyDetails() {
  const { id } = useParams();
  const { place, versions, cart, addToCart } = useApp();
  const [q, setQ] = useState('');
  const load = useLoad(`/stores/${encodeURIComponent(id)}?lat=${place.lat}&lng=${place.lng}`, [versions.inventory]);
  const count = cart.filter((c) => c.storeId === Number(id)).length;
  return (
    <>
      <BackLink to="/pharmacies">All pharmacies</BackLink>
      <State load={load}>{(s) => {
        const rows = s.inventory.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
        return (
          <>
            <Header title={s.name}>{s.area}, {s.city} {s.pincode} · {s.distanceKm} km · {hoursText(s)}</Header>
            <div className="two-col" style={{ marginBottom: 20 }}>
              <div className="glass-card card"><MapView stores={[s]} height={220} /></div>
              <div className="glass-card card stack">
                <div><OpenBadge open={s.open} /></div>
                {!s.open && <p className="muted">This pharmacy is closed, so reservations are paused.</p>}
                <a className="glass-btn btn-secondary btn-block" href={directionsUrl(s)} target="_blank" rel="noreferrer">Get Directions</a>
                <a className="glass-btn btn-ghost btn-block" href={`tel:${s.phone}`}>Call {s.phone}</a>
                {count > 0 && <Link className="glass-btn btn-primary btn-block" to="/cart">Go to cart ({count})</Link>}
              </div>
            </div>
            <div className="glass-card card">
              <div className="flex-between"><h3>Medicine Inventory</h3><input className="input-glass" placeholder="Filter list…" aria-label="Filter inventory" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              {!rows.length ? <Empty><p>No medicines match.</p></Empty> : (
                <div className="table-scroll"><table className="styled">
                  <thead><tr><th>Medicine</th><th>Price</th><th>Stock</th><th>Updated</th><th /></tr></thead>
                  <tbody>{rows.map((i) => {
                    const added = cart.some((c) => c.storeId === s.id && c.medicineId === i.medicineId);
                    return (
                      <tr key={i.medicineId}>
                        <td><strong>{i.name}</strong><div className="muted">{i.form}{i.prescriptionType === 'Prescription' ? ' · Prescription needed' : ''}</div></td>
                        <td>{rupees(i.price)}</td>
                        <td><StockBadge status={i.status} /> {i.stock}</td>
                        <td className="muted">{when(i.updatedAt)}</td>
                        <td><button className="glass-btn btn-secondary btn-sm" aria-label={`Add ${i.name}`} disabled={!i.stock || added || !s.open} onClick={() => addToCart(s, i)}>{added ? 'In cart' : 'Add'}</button></td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              )}
            </div>
          </>
        );
      }}</State>
    </>
  );
}
