export const stockStatus = (stock) => (stock <= 0 ? 'out' : stock <= 5 ? 'low' : 'in');

export function minutesNowIndia(date = new Date()) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(date).split(':').map(Number);
  return (h % 24) * 60 + m;
}
export function isOpen(store, now = minutesNowIndia()) {
  if (store.opens === 0 && store.closes === 1440) return true;
  if (store.opens <= store.closes) return now >= store.opens && now < store.closes;
  return now >= store.opens || now < store.closes; // overnight
}

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export const DEFAULT_LOCATION = { lat: 12.9716, lng: 77.5946 }; // Bengaluru centre
export function locationFrom(q) {
  const lat = Number(q?.lat), lng = Number(q?.lng);
  const ok = q?.lat != null && q?.lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return ok ? { lat, lng } : DEFAULT_LOCATION;
}

export function publicStore(s, from, now) {
  return {
    id: s.id, name: s.name, area: s.area, city: s.city, state: s.state, pincode: s.pincode, phone: s.phone,
    lat: s.lat, lng: s.lng, opens: s.opens, closes: s.closes, open: isOpen(s, now),
    distanceKm: from ? Math.round(distanceKm(from, s) * 10) / 10 : null,
  };
}

// Rank: most requested medicines in stock, then open now, then nearest.
export const rankMatches = (list) =>
  list.sort((a, b) => b.available - a.available || Number(b.open) - Number(a.open) || a.distanceKm - b.distanceKm);
