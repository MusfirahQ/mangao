import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { STATUS_LABEL, isActive } from '../lib/data.js';
import usePolling from '../lib/usePolling.js';
import { notify } from '../lib/notify.js';
import { useAuth } from './AuthContext.jsx';
import { useSettings } from './SettingsContext.jsx';

// The logged-in customer's orders. Refreshed every 20 s while one is active, with a Mangao
// notification (chime + popup) when a status changes.
const OrdersContext = createContext(null);

const STATUS_NEWS = {
  accepted: 'The store accepted your order',
  preparing: 'Your order is being prepared',
  ready: 'Your order is ready to collect',
  on_the_way: 'Your order is on the way',
  delivered: 'Your order was delivered. Enjoy!',
  collected: 'Order collected. Enjoy!',
  cancelled: 'Your order was cancelled',
  rejected: 'The store could not take your order. You have not been charged.',
};
const STAFF_ROLES = ['partner', 'rider', 'admin']; // they get their own alerts in their portals

export function OrdersProvider({ children }) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [orders, setOrders] = useState([]);
  const known = useRef(new Map());

  const canAnnounce = Boolean(user) && settings.notifOrder && !STAFF_ROLES.includes(user?.role);
  const announceRef = useRef(canAnnounce);
  announceRef.current = canAnnounce;

  /** Chime + popup when an order moved on since we last saw it. */
  const announce = useCallback((o, was) => {
    if (!announceRef.current || !was || was === o.status) return;
    notify({
      kind: 'status',
      title: `Order #${o.id}`,
      body: `${STATUS_NEWS[o.status] || STATUS_LABEL[o.status] || o.status}${o.storeName ? ` · ${o.storeName}` : ''}`,
      icon: o.status === 'on_the_way' ? 'bi-bicycle' : ['delivered', 'collected'].includes(o.status) ? 'bi-bag-heart-fill' : ['cancelled', 'rejected'].includes(o.status) ? 'bi-x-circle-fill' : 'bi-bell-fill',
      href: `/track/${o.id}`,
    });
  }, []);

  const load = useCallback(async ({ notify: shouldAnnounce = true } = {}) => {
    if (!user) { setOrders([]); known.current = new Map(); return; }
    try {
      const res = await api('/orders');
      if (shouldAnnounce) res.orders.forEach((o) => announce(o, known.current.get(o.id)));
      known.current = new Map(res.orders.map((o) => [o.id, o.status]));
      setOrders(res.orders);
    } catch { /* keep last known */ }
  }, [user, announce]);

  useEffect(() => { load({ notify: false }); }, [load]);
  usePolling(load, 20000, Boolean(user) && orders.some(isActive));

  /** Replace one order after an update (cancel, rate, live refresh). A live status change from the
   *  store or rider still chimes; the customer's own cancel does not. */
  const upsert = useCallback((order) => {
    if (order.status !== 'cancelled') announce(order, known.current.get(order.id));
    known.current.set(order.id, order.status);
    setOrders((list) => (list.some((o) => o.id === order.id) ? list.map((o) => (o.id === order.id ? order : o)) : [order, ...list]));
  }, [announce]);

  return <OrdersContext.Provider value={{ orders, reload: load, upsert, setOrders }}>{children}</OrdersContext.Provider>;
}

export const useOrders = () => useContext(OrdersContext);
