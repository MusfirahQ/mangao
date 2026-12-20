import { api } from './api.js';
import { STATUS_LABEL } from './data.js';
import { useUI } from '../context/UIContext.jsx';

/**
 * Returns `change(order, status, { note, confirmed })` that moves an order to its next status,
 * then calls `refresh`. Asks for confirmation before declining or cancelling unless `confirmed`.
 * Resolves to true when the server accepted the change.
 */
export default function useStatusChange(refresh) {
  const { toast, toastError, confirm } = useUI();
  return async (order, status, { note, confirmed = false } = {}) => {
    if (!confirmed) {
      if (status === 'rejected' && !(await confirm({ title: `Decline order ${order.id}?`, text: 'The customer will be told the store could not take it.', confirmLabel: 'Decline' }))) return false;
      if (status === 'cancelled' && !(await confirm({ title: `Cancel order ${order.id}?`, text: 'This stops the order for the customer and the store.', confirmLabel: 'Cancel order' }))) return false;
    }
    let ok = false;
    try {
      await api(`/orders/${encodeURIComponent(order.id)}/status`, { method: 'POST', body: note ? { status, note } : { status } });
      toast(`${order.id}: ${STATUS_LABEL[status]}`, { icon: 'bi-check2-circle', type: 'ok' });
      ok = true;
    } catch (err) { toastError(err); }
    await refresh();
    return ok;
  };
}
