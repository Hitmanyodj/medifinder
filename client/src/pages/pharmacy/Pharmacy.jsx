import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../context.jsx';
import { useLoad } from '../../hooks.js';
import { Header, State, Empty, StockBadge, StatusBadge, Switch, Countdown, rupees, when, clock, ACTIVE } from '../../components/ui.jsx';

const useSummary = () => {
  const { versions } = useApp();
  return useLoad('/pharmacy/summary', [versions.inventory, versions.reservations]);
};

const LowStock = ({ s }) => (
  <div className="glass-card card stack">
    <div className="flex-between"><h3 style={{ margin: 0 }}>Needs restocking</h3><Link className="link" to="/pharmacy/inventory">Manage →</Link></div>
    {[...s.out, ...s.low].slice(0, 10).map((i) => <div key={i.medicineId} className="list-row"><span className="grow">{i.name} ({i.stock})</span><StockBadge status={i.status} /></div>)}
    {!s.out.length && !s.low.length && <p className="muted">All stock levels are healthy.</p>}
  </div>
);

export function Dashboard() {
  const { user } = useApp();
  const load = useSummary();
  return (
    <>
      <Header title={user.name}>Today at a glance.</Header>
      <State load={load}>{(s) => (
        <>
          <div className="grid-4" style={{ marginBottom: 20 }}>
            {[[s.medicines, 'Medicines listed'], [s.activeReservations, 'Active reservations'], [s.low.length, 'Low stock'], [s.out.length, 'Out of stock']].map(([n, label]) => (
              <div key={label} className="glass-card stat-card"><div className="num">{n}</div><div className="lbl">{label}</div></div>
            ))}
          </div>
          <div className="two-col">
            <LowStock s={s} />
            <div className="glass-card card"><h3>Reservations</h3><p className="muted">{s.activeReservations} waiting for action or pickup.</p><Link className="glass-btn btn-primary" to="/pharmacy/reservations">Open reservations</Link></div>
          </div>
        </>
      )}</State>
    </>
  );
}

function ItemModal({ item, listed, onClose, onSaved }) { // item = null means "add"
  const { toast } = useApp();
  const catalogue = useLoad(item ? null : '/medicines');
  const [f, setF] = useState({ medicineId: '', name: '', genericName: '', form: '', strength: '', prescriptionType: 'Prescription', price: item?.price ?? '', stock: item?.stock ?? '' });
  const isNew = f.medicineId === 'new';
  const input = (key, label, props) => (
    <label className="muted">{label}<input className="input-glass" style={{ width: '100%' }} required={key !== 'strength'} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...props} /></label>
  );
  async function save(e) {
    e.preventDefault();
    const numbers = { price: Number(f.price), stock: Number(f.stock) };
    try {
      if (item) await api(`/pharmacy/inventory/${item.medicineId}`, { method: 'PATCH', body: numbers });
      else await api('/pharmacy/inventory', { method: 'POST', body: isNew
        ? { ...numbers, medicine: { name: f.name, genericName: f.genericName, form: f.form, strength: f.strength, prescriptionType: f.prescriptionType } }
        : { ...numbers, medicineId: Number(f.medicineId) } });
      toast(item ? 'Changes saved' : 'Medicine added');
      onSaved();
    } catch (err) { toast(err.message); }
  }
  return (
    <div className="modal-overlay show" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal-box glass-card stack" onSubmit={save} style={{ maxHeight: '90vh', overflow: 'auto', background: 'var(--surface-solid)', transform: 'none' }}>
        <div className="flex-between"><h3 style={{ margin: 0 }}>{item ? `Edit ${item.name}` : 'Add medicine'}</h3><button type="button" className="link" aria-label="Close" onClick={onClose}>✕</button></div>
        {!item && (
          <label className="muted">Medicine
            <select className="input-glass" style={{ width: '100%' }} required value={f.medicineId} onChange={(e) => setF({ ...f, medicineId: e.target.value })}>
              <option value="">Choose…</option><option value="new">➕ Not in the catalogue</option>
              {catalogue.data?.filter((m) => !listed.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        )}
        {isNew && <>{input('name', 'Name')}{input('genericName', 'Generic name')}{input('form', 'Dosage form')}{input('strength', 'Strength')}
          <label className="muted">Type<select className="input-glass" style={{ width: '100%' }} value={f.prescriptionType} onChange={(e) => setF({ ...f, prescriptionType: e.target.value })}><option>Prescription</option><option>OTC</option></select></label></>}
        {input('price', 'Price (₹)', { type: 'number', min: 0, step: '0.01' })}
        {input('stock', 'Available stock', { type: 'number', min: 0, step: 1 })}
        <p className="muted">Units held by active reservations are already deducted. Stock status is set automatically.</p>
        <button className="glass-btn btn-primary btn-block">Save</button>
      </form>
    </div>
  );
}

export function Inventory() {
  const { versions, toast } = useApp();
  const load = useLoad('/pharmacy/inventory', [versions.inventory]);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(undefined);
  async function remove(i) {
    if (!window.confirm(`Remove ${i.name} from your inventory?`)) return;
    try { await api(`/pharmacy/inventory/${i.medicineId}`, { method: 'DELETE' }); toast('Removed'); load.reload(); }
    catch (e) { toast(e.message); }
  }
  return (
    <>
      <Header title="Inventory">Changes reach customers immediately.</Header>
      <div className="glass-card card wrap" style={{ marginBottom: 18 }}>
        <input className="input-glass grow" placeholder="Search medicine…" aria-label="Search inventory" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="glass-btn btn-primary" onClick={() => setModal(null)}>+ Add Medicine</button>
      </div>
      <State load={load}>{(all) => {
        const rows = all.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
        return (
          <div className="glass-card card table-scroll">
            {!rows.length ? <Empty><p>No medicines match.</p></Empty> : (
              <table className="styled">
                <thead><tr><th>Medicine</th><th>Price</th><th>Stock</th><th>Updated</th><th>Actions</th></tr></thead>
                <tbody>{rows.map((i) => (
                  <tr key={i.medicineId}>
                    <td><strong>{i.name}</strong></td><td>{rupees(i.price)}</td><td>{i.stock} <StockBadge status={i.status} /></td><td className="muted">{when(i.updatedAt)}</td>
                    <td><div className="wrap">
                      <button className="glass-btn btn-secondary btn-sm" aria-label={`Edit ${i.name}`} onClick={() => setModal(i)}>Edit</button>
                      <button className="glass-btn btn-danger btn-sm" aria-label={`Remove ${i.name}`} onClick={() => remove(i)}>Remove</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </div>
        );
      }}</State>
      {modal !== undefined && <ItemModal item={modal} listed={new Set(load.data?.map((i) => i.medicineId))} onClose={() => setModal(undefined)} onSaved={() => { setModal(undefined); load.reload(); }} />}
    </>
  );
}

export function Orders() {
  const { versions, toast } = useApp();
  const load = useLoad('/pharmacy/reservations', [versions.reservations]);
  const [all, setAll] = useState(false);
  const act = (r, action) => api(`/pharmacy/reservations/${r.id}/${action}`, { method: 'POST' })
    .then(() => toast(`${r.code} updated`)).catch((e) => toast(e.message)).finally(load.reload);
  return (
    <>
      <Header title="Reservations">Confirm, prepare and hand over.</Header>
      <div className="tabs" style={{ marginBottom: 18 }}>
        <button className={`tab-btn ${all ? '' : 'active'}`} onClick={() => setAll(false)}>Active</button>
        <button className={`tab-btn ${all ? 'active' : ''}`} onClick={() => setAll(true)}>All</button>
      </div>
      <State load={load}>{(list) => {
        const rows = list.filter((r) => all || ACTIVE.includes(r.status));
        if (!rows.length) return <Empty icon="📋"><p>No reservations here yet.</p></Empty>;
        return <div className="stack">{rows.map((r) => (
          <div key={r.id} className="glass-card card" data-testid="order">
            <div className="flex-between">
              <div><h3 style={{ margin: 0 }}>{r.code}</h3><p className="muted">{r.customerName}{r.customerPhone ? ` · ${r.customerPhone}` : ''} · {when(r.createdAt)}</p></div>
              <div className="wrap">{ACTIVE.includes(r.status) && <Countdown until={r.expiresAt} />}<StatusBadge status={r.status} /></div>
            </div>
            {r.items.map((i) => <div key={i.medicineId}>{i.name} × {i.quantity} {i.prescriptionType === 'Prescription' && <span className="badge badge-yellow">Check prescription</span>}</div>)}
            <div className="wrap" style={{ marginTop: 12 }}>
              {r.status === 'Pending' && <><button className="glass-btn btn-success" onClick={() => act(r, 'confirm')}>Confirm</button><button className="glass-btn btn-danger" onClick={() => act(r, 'reject')}>Reject</button></>}
              {r.status === 'Confirmed' && <button className="glass-btn btn-primary" onClick={() => act(r, 'ready')}>Mark ready for pickup</button>}
              {r.status === 'Ready' && <button className="glass-btn btn-success" onClick={() => act(r, 'complete')}>✓ Picked up</button>}
            </div>
          </div>
        ))}</div>;
      }}</State>
    </>
  );
}

const Bars = ({ title, data, empty }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="glass-card card stack">
      <h3 style={{ margin: 0 }}>{title}</h3>
      {!data.length && <p className="muted">{empty}</p>}
      {data.map((d) => <div key={d.name}><div className="flex-between"><span>{d.name}</span><strong>{d.value}</strong></div><div className="progress-bar"><div className="fill" style={{ width: `${(d.value / max) * 100}%` }} /></div></div>)}
    </div>
  );
};

export function Analytics() {
  const load = useSummary();
  return (
    <>
      <Header title="Analytics">Calculated from recorded searches, reservations and your stock.</Header>
      <State load={load}>{(s) => (
        <>
          <div className="glass-card stat-card" style={{ marginBottom: 20 }}><div className="num">₹{s.stockValue.toLocaleString('en-IN')}</div><div className="lbl">Value of available stock</div></div>
          <div className="two-col">
            <Bars title="Most searched (all customers)" data={s.searched} empty="No searches recorded yet." />
            <Bars title="Most reserved from you (units)" data={s.reserved} empty="No reservations yet." />
            <LowStock s={s} />
          </div>
        </>
      )}</State>
    </>
  );
}

export function PharmacyProfile() {
  const { toast, theme, toggleTheme, logout } = useApp();
  const load = useLoad('/pharmacy/profile');
  const [f, setF] = useState(null);
  useEffect(() => { if (load.data) setF(load.data); }, [load.data]);
  const toMinutes = (v) => { const [h, m] = v.split(':').map(Number); return h * 60 + m; };
  const allDay = f && f.opens === 0 && f.closes === 1440;
  async function save(e) {
    e.preventDefault();
    try { await api('/pharmacy/profile', { method: 'PATCH', body: { phone: f.phone, opens: f.opens, closes: f.closes, autoAccept: f.autoAccept } }); toast('Saved'); }
    catch (err) { toast(err.message); }
  }
  return (
    <>
      <Header title="Pharmacy Profile" />
      <State load={load}>{() => f && (
        <form className="glass-card card narrow stack" onSubmit={save}>
          <div><h2 style={{ margin: 0 }}>{f.name}</h2><p className="muted">{f.area}, {f.city} {f.pincode}</p></div>
          <label className="muted">Phone<input className="input-glass" style={{ width: '100%' }} value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <div className="settings-row"><strong>Open 24 hours</strong><Switch label="Open 24 hours" on={allDay} onChange={(on) => setF({ ...f, opens: on ? 0 : 540, closes: on ? 1440 : 1260 })} /></div>
          {!allDay && <div className="grid-2">
            <label className="muted">Opens<input type="time" className="input-glass" style={{ width: '100%' }} required value={clock(f.opens)} onChange={(e) => e.target.value && setF({ ...f, opens: toMinutes(e.target.value) })} /></label>
            <label className="muted">Closes<input type="time" className="input-glass" style={{ width: '100%' }} required value={clock(f.closes % 1440)} onChange={(e) => e.target.value && setF({ ...f, closes: toMinutes(e.target.value) })} /></label>
          </div>}
          <div className="settings-row"><strong>Auto-accept reservations</strong><Switch label="Auto-accept reservations" on={f.autoAccept} onChange={(on) => setF({ ...f, autoAccept: on })} /></div>
          <div className="settings-row"><strong>Dark appearance</strong><Switch label="Dark appearance" on={theme === 'dark'} onChange={toggleTheme} /></div>
          <button className="glass-btn btn-primary">Save changes</button>
          <button type="button" className="glass-btn btn-danger" onClick={logout}>Logout</button>
        </form>
      )}</State>
    </>
  );
}
