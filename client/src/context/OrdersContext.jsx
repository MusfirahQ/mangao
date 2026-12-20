import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { STATUS_LABEL, ORDER_FLOW, isActive } from '../lib/data.js';
import usePolling from '../lib/usePolling.js';
import { notify } from '../lib/notify.js';
import { useAuth } from './AuthContext.jsx';
import { useSettings } from './SettingsContext.jsx';

// The logged-in customer's orders. Refreshed every 10 s while one is active, with a Mangao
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
const STAGE_HEAD = {
  accepted: 'Order accepted', preparing: 'Being prepared', ready: 'Ready to collect', on_the_way: 'On the way',
  delivered: 'Delivered', collected: 'Collected', cancelled: 'Order cancelled', rejected: 'Order declined',
};
const STAGE_ICON = {
  accepted: 'bi-check2-circle', preparing: 'bi-fire', ready: 'bi-bag-check-fill', on_the_way: 'bi-bicycle',
  delivered: 'bi-house-heart-fill', collected: 'bi-bag-heart-fill', cancelled: 'bi-x-circle-fill', rejected: 'bi-x-circle-fill',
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

  /** Stage popup when an order moved on since we last saw it: each stage has its own
   *  sound, colour, icon and a progress bar (placed → accepted → preparing → on the way → delivered). */
  const announce = useCallback((o, was) => {
    if (!announceRef.current || !was || was === o.status) return;
    const stopped = ['cancelled', 'rejected'].includes(o.status);
    const flow = ORDER_FLOW[o.mode] || ORDER_FLOW.delivery;
    const steps = flow.map((st) => STATUS_LABEL[st] || st);
    const at = stopped ? Math.max(0, flow.indexOf(was)) : flow.indexOf(o.status);
    const head = STAGE_HEAD[o.status] || STATUS_LABEL[o.status] || o.status;
    notify({
      kind: 'status',
      sound: `stage-${o.status}`,
      title: `${head} · #${o.id}`,
      body: `${STATUS_NEWS[o.status] || STATUS_LABEL[o.status] || o.status}${o.storeName ? ` · ${o.storeName}` : ''}`,
      icon: STAGE_ICON[o.status] || 'bi-bell-fill',
      stage: { steps, at, tone: stopped ? 'cancelled' : o.status === 'collected' ? 'delivered' : o.status },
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
  usePolling(load, 10000, Boolean(user) && orders.some(isActive)); // every 10 s so stage alerts arrive quickly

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
