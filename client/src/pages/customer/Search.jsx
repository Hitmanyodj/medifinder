import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../context.jsx';
import MedicinePicker from '../../components/MedicinePicker.jsx';
import { Header, Empty, Loading, StockBadge, OpenBadge, rupees, when } from '../../components/ui.jsx';

export default function Search() {
  const { terms, setTerms, place, versions, cart, addToCart, setCart, toast } = useApp();
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ openNow: false, allOnly: false, maxKm: 0 });
  const logged = useRef(new Set());
  const ids = terms.map((t) => t.id).join(',');

  useEffect(() => {
    if (!ids) { setResults(null); return undefined; }
    let alive = true;
    const log = !logged.current.has(ids); // count each search once, not on live refresh
    logged.current.add(ids);
    api('/match', { method: 'POST', body: { medicineIds: terms.map((t) => t.id), lat: place.lat, lng: place.lng, log } })
      .then((list) => { if (alive) { setResults({ ids, list }); setError(''); } })
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [ids, place.lat, place.lng, versions.inventory]);

  const add = (m) => setTerms((t) => (t.some((x) => x.id === m.id) ? t : [...t, { id: m.id, name: m.name }]));
  const notifyMe = (store, item) => api('/alerts', { method: 'POST', body: { storeId: store.id, medicineId: item.medicineId } })
    .then(() => toast(`We will notify you when ${item.name} is back at ${store.name}`)).catch((e) => toast(e.message));
  const inCart = (s, i) => cart.some((c) => c.storeId === s.id && c.medicineId === i.medicineId);
  const addAll = (s) => {
    const fresh = s.items.filter((i) => i.stock > 0 && !inCart(s, i));
    setCart((c) => [...c, ...fresh.map((i) => ({ storeId: s.id, storeName: s.name, medicineId: i.medicineId, name: i.name, quantity: 1 }))]);
    toast(fresh.length ? `Added ${fresh.length} medicine${fresh.length === 1 ? '' : 's'} to cart` : 'Already in your cart');
  };

  const current = results?.ids === ids ? results.list : null;
  const shown = current?.filter((s) => (!filters.openNow || s.open) && (!filters.allOnly || s.available === s.requested) && (!filters.maxKm || s.distanceKm <= filters.maxKm));

  return (
    <>
      <Header title="Search Medicine">Add one or more medicines. Pharmacies are ranked by availability, then open status, then distance.</Header>
      <div className="glass-card glass-strong card" style={{ marginBottom: 18, position: 'relative', zIndex: 5 }}>
        <MedicinePicker onPick={add} />
        <div className="wrap" style={{ marginTop: 12 }}>
          {terms.map((t) => (
            <span key={t.id} className="badge badge-blue">💊 {t.name}
              <button className="link" aria-label={`Remove ${t.name}`} onClick={() => setTerms((x) => x.filter((y) => y.id !== t.id))}>✕</button>
            </span>
          ))}
          {terms.length > 0 && <button className="link" onClick={() => setTerms([])}>Clear all</button>}
        </div>
        <div className="wrap" style={{ marginTop: 12 }}>
          <label className="muted"><input type="checkbox" checked={filters.openNow} onChange={(e) => setFilters({ ...filters, openNow: e.target.checked })} /> Open now</label>
          <label className="muted"><input type="checkbox" checked={filters.allOnly} onChange={(e) => setFilters({ ...filters, allOnly: e.target.checked })} /> Has everything</label>
          <select className="input-glass" aria-label="Maximum distance" value={filters.maxKm} onChange={(e) => setFilters({ ...filters, maxKm: +e.target.value })}>
            <option value={0}>Any distance</option><option value={5}>Within 5 km</option><option value={10}>Within 10 km</option><option value={20}>Within 20 km</option>
          </select>
        </div>
      </div>

      {!terms.length && <Empty icon="🔍"><p>Start typing to add a medicine.</p></Empty>}
      {error && <Empty icon="⚠️"><p>{error}</p></Empty>}
      {terms.length > 0 && !current && !error && <Loading />}
      {shown?.length === 0 && <Empty><p>No pharmacy matches these filters.</p></Empty>}
      <div className="stack">
        {shown?.map((s, index) => (
          <div key={s.id} className="glass-card card" data-testid="match">
            <div className="flex-between">
              <div>
                {index === 0 && s.available > 0 && <span className="badge badge-blue">🏆 Best match</span>}
                <h3 style={{ margin: '4px 0' }}><Link to={`/pharmacies/${s.id}`}>{s.name}</Link></h3>
                <div className="muted">{s.area} · {s.distanceKm} km</div>
              </div>
              <div className="wrap">
                <OpenBadge open={s.open} />
                <span className={`badge badge-${s.available === s.requested ? 'green' : s.available ? 'yellow' : 'red'}`}>{s.available}/{s.requested} available</span>
              </div>
            </div>
            <div className="divider" />
            <div className="stack">
              {s.items.map((i) => (
                <div key={i.medicineId} className="flex-between">
                  <div className="wrap">
                    <StockBadge status={i.status} /><strong>{i.name}</strong>
                    {i.price != null && <span className="muted">{rupees(i.price)} · {i.stock} left · updated {when(i.updatedAt)}</span>}
                  </div>
                  {i.stock > 0 && <button className="glass-btn btn-secondary btn-sm" disabled={!s.open || inCart(s, i)} onClick={() => addToCart(s, i)}>{inCart(s, i) ? '✓ In cart' : s.open ? '+ Add to cart' : 'Closed'}</button>}
                  {i.status === 'out' && <button className="glass-btn btn-ghost btn-sm" onClick={() => notifyMe(s, i)}>🔔 Notify me</button>}
                </div>
              ))}
            </div>
            {s.open && s.available > 1 && <button className="glass-btn btn-primary btn-sm" style={{ marginTop: 14 }} onClick={() => addAll(s)}>+ Add all available</button>}
          </div>
        ))}
      </div>
    </>
  );
}
