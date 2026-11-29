// Real map (Leaflet + OpenStreetMap). Map tiles need an internet connection.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (color) => L.divIcon({ className: '', html: `<div class="pin" style="background:${color}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });

export default function MapView({ stores, me, onSelect, height }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), fitted = useRef('');
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    map.current = L.map(box.current).setView([12.9716, 77.5946], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => { map.current.remove(); fitted.current = ''; };
  }, []);

  useEffect(() => {
    layer.current.clearLayers();
    const points = [];
    for (const s of stores) {
      const label = document.createElement('span'); // text only, never HTML
      label.textContent = `${s.name} (${s.open ? 'open' : 'closed'})`;
      L.marker([s.lat, s.lng], { icon: pin(s.open ? '#22C55E' : '#EF4444'), title: s.name })
        .bindTooltip(label).on('click', () => select.current?.(s)).addTo(layer.current);
      points.push([s.lat, s.lng]);
    }
    if (me) { L.marker([me.lat, me.lng], { icon: pin('#2563EB'), title: 'You' }).addTo(layer.current); points.push([me.lat, me.lng]); }
    const key = JSON.stringify(points);
    if (points.length && key !== fitted.current) { map.current.fitBounds(points, { padding: [30, 30], maxZoom: 14, animate: false }); fitted.current = key; }
  }, [stores, me?.lat, me?.lng]);

  return <div ref={box} className="leaflet-box" style={height ? { height } : undefined} />;
}
