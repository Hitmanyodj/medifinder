// Profile, settings, notifications and help.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { useLoad } from '../hooks.js';
import { Header, State, Empty, Switch, when } from '../components/ui.jsx';
import MedicinePicker from '../components/MedicinePicker.jsx';

export function Profile() {
  const { user, setUser, logout, toast, setTerms } = useApp();
  const [form, setForm] = useState({ name: user.name, phone: user.phone || '' });
  const saved = useLoad('/saved');
  const history = useLoad('/reservations');
  const call = (path, options) => api(path, options).then(saved.reload).catch((e) => toast(e.message));
  async function save(e) {
    e.preventDefault();
    try { setUser(await api('/me', { method: 'PATCH', body: form })); toast('Profile saved'); }
    catch (err) { toast(err.message); }
  }
  return (
    <>
      <Header title="Profile">{user.login} · {history.data?.length ?? 0} reservations</Header>
      <div className="stack narrow">
        <form className="glass-card card stack" onSubmit={save}>
          <label className="muted">Name<input className="input-glass" style={{ width: '100%' }} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="muted">Phone<input className="input-glass" style={{ width: '100%' }} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <button className="glass-btn btn-primary">Save profile</button>
        </form>
        <div className="glass-card card stack">
          <h3 style={{ margin: 0 }}>Saved medicines</h3>
          <MedicinePicker id="save-search" placeholder="Add to saved medicines…" onPick={(m) => call(`/saved/${m.id}`, { method: 'PUT' })} />
          <State load={saved}>{(list) => (!list.length ? <p className="muted">Nothing saved yet.</p> : list.map((m) => (
            <div key={m.id} className="list-row">
              <strong className="grow">{m.name}</strong>
              <Link className="link" to="/search" onClick={() => setTerms([{ id: m.id, name: m.name }])}>Find</Link>
              <button className="link" aria-label={`Remove ${m.name}`} onClick={() => call(`/saved/${m.id}`, { method: 'DELETE' })}>✕</button>
            </div>
          )))}</State>
        </div>
        <button className="glass-btn btn-danger" onClick={logout}>Logout</button>
      </div>
    </>
  );
}

export function Settings() {
  const { user, setUser, theme, toggleTheme, toast } = useApp();
  const setNotifications = (on) => api('/me', { method: 'PATCH', body: { notificationsOn: on } }).then(setUser).catch((e) => toast(e.message));
  return (
    <>
      <Header title="Settings" />
      <div className="glass-card card narrow">
        <div className="settings-row"><strong>Notifications</strong><Switch label="Notifications" on={user.notificationsOn} onChange={setNotifications} /></div>
        <div className="divider" />
        <div className="settings-row"><strong>Dark appearance</strong><Switch label="Dark appearance" on={theme === 'dark'} onChange={toggleTheme} /></div>
        <p className="muted">Location is chosen from the top bar. GPS is only used if you pick it.</p>
      </div>
    </>
  );
}

export function Notifications() {
  const { versions, setUnread } = useApp();
  const load = useLoad('/notifications', [versions.notifications]);
  useEffect(() => {
    if (load.data?.some((n) => !n.read)) api('/notifications/read', { method: 'POST' }).then(() => setUnread(0)).catch(() => {});
  }, [load.data]);
  return (
    <>
      <Header title="Notifications">Reservation and stock updates.</Header>
      <State load={load}>{(list) => (!list.length ? <Empty icon="🔔"><p>No notifications yet.</p></Empty> : (
        <div className="stack narrow">{list.map((n) => (
          <div key={n.id} className="glass-card card">
            <div className="flex-between"><strong>{!n.read && '● '}{n.title}</strong><span className="muted">{when(n.createdAt)}</span></div>
            <p className="muted">{n.body}</p>
          </div>
        ))}</div>
      ))}</State>
    </>
  );
}

const FAQ = [
  ['Is the stock guaranteed?', 'It is what the pharmacy last recorded. Wait for “Confirmed” before travelling.'],
  ['How long is a reservation held?', 'The countdown on the reservation shows the time left. It restarts when the order is marked ready.'],
  ['Do I need a prescription?', 'Yes for medicines marked Rx. The pharmacist checks the original at pickup.'],
  ['Can I trust the scan?', 'Treat it as a suggestion. Compare each name and strength with your prescription.'],
];
export function Help() {
  return (
    <>
      <Header title="Help & Support">MediFinder does not give medical advice. Ask a doctor or pharmacist.</Header>
      <div className="stack narrow">{FAQ.map(([q, a]) => <details key={q} className="glass-card card"><summary><strong>{q}</strong></summary><p className="muted">{a}</p></details>)}</div>
    </>
  );
}
