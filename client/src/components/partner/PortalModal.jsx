import { useEffect, useRef } from 'react';

/** Simple accessible dialog for the store portal. Esc or the backdrop closes it. */
export default function PortalModal({ title, onClose, children, footer, size = 'modal-lg', labelId = 'portalModalTitle' }) {
  const box = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = box.current?.querySelector('input, select, textarea, button:not(.btn-close)');
    first?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, []);
  return (
    <div className="modal d-block portal-modal" role="dialog" aria-modal="true" aria-labelledby={labelId}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable modal-fullscreen-sm-down ${size}`}>
        <div className="modal-content" ref={box}>
          <div className="modal-header">
            <h2 className="modal-title h5" id={labelId}>{title}</h2>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-footer">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
