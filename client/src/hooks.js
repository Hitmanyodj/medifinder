import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

// Loads data and reloads whenever `deps` change (used for live updates).
export function useLoad(path, deps = [], options) {
  const [state, setState] = useState({ data: null, error: '', loading: true, key: path });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!path) { setState({ data: null, error: '', loading: false, key: path }); return undefined; }
    api(path, options)
      .then((data) => alive && setState({ data, error: '', loading: false, key: path }))
      .catch((e) => alive && setState({ data: null, error: e.message, loading: false, key: path }));
    return () => { alive = false; };
  }, [path, nonce, ...deps]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  // never show data that belongs to a different page
  return state.key === path ? { ...state, reload } : { data: null, error: '', loading: true, reload };
}
