import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../context.jsx';
import MedicinePicker from '../../components/MedicinePicker.jsx';
import { Header } from '../../components/ui.jsx';

// A clearly-labelled practice image, drawn in the browser.
function sampleImage() {
  const c = document.createElement('canvas');
  c.width = 900; c.height = 560;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 560);
  g.fillStyle = '#111'; g.font = 'bold 34px Arial';
  g.fillText('SAMPLE ONLY - NOT A REAL PRESCRIPTION', 40, 70);
  g.font = '36px Arial';
  ['Rx', '1. Paracetamol 500 mg', '2. Cetirizine 10 mg', '3. Amoxicillin 500 mg', '4. Pantoprazole 40 mg'].forEach((t, i) => g.fillText(t, 60, 170 + i * 75));
  return new Promise((resolve) => c.toBlob((b) => resolve(new File([b], 'sample.png', { type: 'image/png' })), 'image/png'));
}

export default function Prescription() {
  const { setTerms, toast } = useApp();
  const go = useNavigate();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState([]); // medicines the user has confirmed [{id,name}]

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function scan(file) {
    if (!file) return;
    setPreview(URL.createObjectURL(file)); setBusy(true); setResult(null); setError(''); setChosen([]);
    try {
      const body = new FormData();
      body.append('image', file);
      const data = await api('/prescription', { method: 'POST', body });
      setResult(data);
      const ticked = data.detected.flatMap((d) => d.candidates.filter((c) => c.medicineId === d.selected).map((c) => ({ id: c.medicineId, name: c.name })));
      setChosen([...new Map(ticked.map((t) => [t.id, t])).values()]);
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  const has = (id) => chosen.some((c) => c.id === id);
  const toggle = (id, name) => setChosen((list) => (list.some((c) => c.id === id) ? list.filter((c) => c.id !== id) : [...list, { id, name }]));
  const detectedIds = new Set(result?.detected.flatMap((d) => d.candidates.map((c) => c.medicineId)));

  return (
    <>
      <Header title="Scan Your Prescription">Upload a clear photo. Check every medicine yourself before searching. The image is not stored.</Header>
      <div className="two-col">
        <div className="glass-card card stack">
          <label className="upload-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); scan(e.dataTransfer.files[0]); }}>
            <div className="big-ic">📄</div>
            <p><strong>Drop a photo here or tap to choose</strong></p>
            <p className="muted">JPG, PNG or WEBP, up to 8 MB. Printed text works best; handwriting is often misread.</p>
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Prescription photo" onChange={(e) => { scan(e.target.files[0]); e.target.value = ''; }} style={{ maxWidth: '100%' }} />
          </label>
          <button className="glass-btn btn-ghost btn-block" disabled={busy} onClick={async () => scan(await sampleImage())}>Use sample prescription</button>
          {preview && <img src={preview} alt="Your upload" style={{ width: '100%', borderRadius: 12, border: '1px solid var(--divider-color)' }} />}
        </div>
        <div className="glass-card card stack">
          <h3 style={{ margin: 0 }}>Confirm your medicines</h3>
          {busy && <><div className="scan-anim"><div className="bar" /></div><p className="muted">Reading the image…</p></>}
          {error && <p role="alert" className="badge badge-red">{error}</p>}
          {!busy && !result && !error && <p className="muted">Detected medicines will appear here.</p>}
          {result && !result.detected.length && <p className="muted">No catalogue medicines were recognised. Add them by name below.</p>}
          {result?.detected.map((d, n) => (
            <div key={n} className="list-row" style={{ display: 'block' }} data-testid="detected">
              <div className="flex-between"><span className="muted">Read: “{d.line}”</span><span className={`badge badge-${d.confidence >= 80 ? 'green' : 'yellow'}`}>{d.confidence}% confidence</span></div>
              {d.candidates.map((c) => (
                <label key={c.medicineId} style={{ display: 'block', padding: '6px 0' }}>
                  <input type="checkbox" checked={has(c.medicineId)} onChange={() => toggle(c.medicineId, c.name)} /> <strong>{c.name}</strong> <span className="muted">{c.form}{c.strength === 'different' ? ' · different strength' : ''}</span>
                </label>
              ))}
              {d.warnings.map((w) => <p key={w} className="muted">⚠️ {w}</p>)}
            </div>
          ))}
          {result && (
            <>
              <p className="muted">Anything missing?</p>
              <MedicinePicker id="rx-add" onPick={(m) => !has(m.id) && toggle(m.id, m.name)} />
              <div className="wrap">{chosen.filter((c) => !detectedIds.has(c.id)).map((c) => <button key={c.id} className="badge badge-blue link" onClick={() => toggle(c.id, c.name)}>{c.name} ✕</button>)}</div>
              <button className="glass-btn btn-primary btn-block" disabled={!chosen.length}
                onClick={() => { setTerms(chosen); toast('Matching pharmacies to your list'); go('/search'); }}>
                I have checked these — find pharmacies ({chosen.length})
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
