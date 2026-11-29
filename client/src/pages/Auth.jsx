import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context.jsx';

export default function Auth({ mode }) { // 'login' | 'register' | 'pharmacy'
  const { signIn, theme, toggleTheme } = useApp();
  const go = useNavigate();
  const [form, setForm] = useState({ name: '', login: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pharmacy = mode === 'pharmacy', register = mode === 'register';

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const body = register ? form : { login: form.login, password: form.password, role: pharmacy ? 'pharmacy' : 'user' };
      const { user, token } = await api(`/auth/${register ? 'register' : 'login'}`, { method: 'POST', body });
      signIn(user, token);
      go(user.role === 'pharmacy' ? '/pharmacy' : '/', { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  }

  const field = (key, label, props) => (
    <div className="auth-field">
      <label htmlFor={key}>{label}</label>
      <input id={key} className="input-glass" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <div className="auth-wrap">
      <button className="auth-theme-toggle" onClick={toggleTheme} aria-label="Toggle dark mode">{theme === 'dark' ? '☀️' : '🌙'}</button>
      <div className={`auth-brand-panel ${pharmacy ? 'pharmacy' : ''}`}>
        <div className="auth-brand-topbar"><div className="auth-brand-logo-sm">💊</div><span>MediFinder</span></div>
        <div className="auth-brand-inner">
          <h2>{pharmacy ? 'Run your pharmacy from one dashboard.' : 'Find the right medicine at the right pharmacy.'}</h2>
          <p>{pharmacy ? 'Manage live inventory, handle reservations and see demand.' : 'Upload a prescription or search, compare nearby stock, and reserve.'}</p>
        </div>
        <div />
      </div>
      <div className="auth-form-panel">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-card-mobile-logo"><div className="dot">💊</div><span>MediFinder</span></div>
          <h1 className="auth-title">{pharmacy ? 'Pharmacy Login' : register ? 'Create your account' : 'Welcome back to MediFinder'}</h1>
          <p className="auth-subtitle">{pharmacy ? 'For verified, registered pharmacies.' : 'Live medicine availability and reservations.'}</p>
          {error && <div className="auth-error" style={{ display: 'block' }} role="alert">{error}</div>}
          {register && field('name', 'Full name', { required: true, autoComplete: 'name' })}
          {field('login', pharmacy ? 'Pharmacy ID' : register ? 'Email or User ID' : 'User ID / Email', { required: true, type: 'text', autoComplete: 'username' })}
          {register && field('phone', 'Phone (optional)', { type: 'tel' })}
          {field('password', 'Password', { required: true, type: 'password', minLength: register ? 6 : undefined, autoComplete: register ? 'new-password' : 'current-password' })}
          <button className="glass-btn btn-primary btn-block" disabled={busy}>{register ? 'Sign up' : 'Log in'}</button>
          <p className="muted" style={{ textAlign: 'center' }}>
            {mode === 'login' && <>No account? <Link className="link" to="/register">Sign up</Link> · <Link className="link" to="/pharmacy/login">Pharmacy login</Link></>}
            {mode !== 'login' && <Link className="link" to="/login">← Customer login</Link>}
          </p>
        </form>
      </div>
    </div>
  );
}
