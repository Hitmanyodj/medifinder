// Search box with suggestions. Users pick an exact medicine, so strengths are never guessed.
import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function MedicinePicker({ onPick, placeholder = 'Type a medicine or generic name…', id = 'medicine-search' }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    setResults(null); setActive(0);
    if (q.trim().length < 2) return undefined;
    let alive = true;
    const t = setTimeout(() => api(`/medicines?q=${encodeURIComponent(q)}`).then((r) => alive && setResults(r)).catch(() => alive && setResults([])), 150);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  const pick = (m) => { onPick(m); setQ(''); };
  const onKey = (e) => {
    if (e.key === 'Escape') setQ('');
    if (!results?.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % results.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length); }
    if (e.key === 'Enter') { e.preventDefault(); pick(results[active]); }
  };

  return (
    <div style={{ position: 'relative' }}>
      <input id={id} className="input-glass" style={{ width: '100%' }} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
        placeholder={placeholder} aria-label="Search medicines" autoComplete="off" />
      {results && (
        <div className="suggest">
          {results.length === 0 && <div className="muted" style={{ padding: 14 }}>No exact match for “{q}”. Check the spelling and strength.</div>}
          {results.map((m, i) => (
            <button key={m.id} type="button" className={i === active ? 'on' : ''} onClick={() => pick(m)}>
              <strong>{m.name}</strong> <span className="muted">{m.genericName} · {m.form}{m.prescriptionType === 'Prescription' ? ' · Rx' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
