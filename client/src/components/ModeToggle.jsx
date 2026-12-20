import { useCart } from '../context/CartContext.jsx';
import { useUI } from '../context/UIContext.jsx';

export default function ModeToggle() {
  const { mode, setMode } = useCart();
  const { toast } = useUI();
  const change = (m) => {
    if (m === mode) return;
    setMode(m);
    toast(m === 'pickup' ? 'Switched to Pickup — no delivery fees or minimums' : 'Switched to Delivery', { icon: m === 'pickup' ? 'bi-bag' : 'bi-bicycle' });
  };
  return (
    <div className="mode-toggle" role="radiogroup" aria-label="Order mode">
      {[['delivery', 'bi-bicycle', 'Delivery'], ['pickup', 'bi-bag', 'Pickup']].map(([m, icon, label]) => (
        <button key={m} type="button" className="mode-btn" role="radio" aria-checked={mode === m} onClick={() => change(m)}>
          <i className={`bi ${icon}`} aria-hidden="true" /><span>{label}</span>
        </button>
      ))}
    </div>
  );
}
