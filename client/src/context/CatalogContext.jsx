import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';

// Stores and products from GET /api/catalog.
// Fetched again every 5 minutes while the tab is visible, because opening hours change during the day.
const REFRESH_MS = 5 * 60 * 1000;
const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const [stores, setStores] = useState([]);
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const lastLoad = useRef(0);

  const reload = useCallback(async () => {
    lastLoad.current = Date.now();
    try {
      const data = await api('/catalog');
      setStores(data.stores);
      setProducts(data.products);
      setStatus('ready');
    } catch {
      setStatus((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) reload(); }, REFRESH_MS);
    // coming back to a tab that was hidden for a while: refresh straight away
    const onVisible = () => { if (!document.hidden && Date.now() - lastLoad.current > REFRESH_MS) reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [reload]);

  const value = useMemo(() => {
    const storeMap = new Map(stores.map((s) => [s.id, s]));
    const productMap = new Map(products.map((p) => [p.id, p]));
    return {
      stores, products, status, reload,
      vendorById: (id) => storeMap.get(id) || null,
      productById: (id) => productMap.get(id) || null,
    };
  }, [stores, products, status, reload]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export const useCatalog = () => useContext(CatalogContext);
