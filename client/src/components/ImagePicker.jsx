import { useId, useRef, useState } from 'react';
import { uploadImage } from '../lib/imageUpload.js';
import { imageUrl } from './Common.jsx';

const STAGE_TEXT = { resizing: 'Making the photo smaller…', uploading: 'Uploading…', done: 'Photo saved' };

/**
 * Choose / take a photo, shrink it in the browser and upload it.
 * Props:
 *   value      current image value ("img:<id>", a built-in picture key, or '')
 *   onChange   called with the new "img:<id>" value (or '' when removed)
 *   label      field label (default "Photo")
 *   shape      'wide' (16:9 cover) | 'square' (logo / item thumbnail)   default 'square'
 *   allowRemove  show a Remove button (default true)
 *   hint       small help text under the buttons
 *   disabled
 */
export default function ImagePicker({ value, listingId, fallbackSrc, onChange, label = 'Photo', shape = 'square', allowRemove = true, hint = '', disabled = false }) {
  const id = useId();
  const fileRef = useRef(null);
  const camRef = useRef(null);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(''); // local data URL shown straight after upload
  const busy = stage === 'resizing' || stage === 'uploading';
  const src = preview || imageUrl(value, listingId) || fallbackSrc;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const res = await uploadImage(file, { onProgress: setStage });
      setPreview(res.dataUrl);
      onChange(res.image);
      setTimeout(() => setStage(''), 2500);
    } catch (err) {
      setStage('');
      setError(err.message || 'The photo could not be uploaded. Please try again.');
    }
  };
  const remove = () => { setPreview(''); setError(''); onChange(''); };

  return (
    <div className={`image-picker ip-${shape}`}>
      <span className="form-label d-block" id={`${id}-label`}>{label}</span>
      <div className="ip-row">
        <div className={`ip-preview ${src ? 'has-img' : ''}`} aria-hidden={!src}>
          {src ? <img src={src} alt={`${label} preview`} onError={() => setPreview('')} /> : <i className="bi bi-image" aria-hidden="true" />}
          {busy && <span className="ip-busy"><span className="spinner-border spinner-border-sm" aria-hidden="true" /></span>}
        </div>
        <div className="ip-controls">
          <div className="d-flex flex-wrap gap-2">
            <button type="button" className="btn btn-dark" disabled={busy || disabled} onClick={() => fileRef.current?.click()} aria-describedby={`${id}-label`}>
              <i className="bi bi-upload" aria-hidden="true" /> {src ? 'Change photo' : 'Choose photo'}
            </button>
            <button type="button" className="btn btn-outline-dark ip-camera" disabled={busy || disabled} onClick={() => camRef.current?.click()} aria-describedby={`${id}-label`}>
              <i className="bi bi-camera" aria-hidden="true" /> Take photo
            </button>
            {allowRemove && value && !busy && (
              <button type="button" className="btn btn-link text-danger" disabled={disabled} onClick={remove}>Remove</button>
            )}
          </div>
          <p className="ip-status small mb-0" aria-live="polite">
            {stage ? <span className={stage === 'done' ? 'text-success' : ''}>{stage === 'done' && <i className="bi bi-check-circle-fill" aria-hidden="true" />} {STAGE_TEXT[stage]}</span>
              : error ? <span className="text-danger"><i className="bi bi-exclamation-triangle-fill" aria-hidden="true" /> {error}</span>
                : hint ? <span className="text-body-secondary">{hint}</span> : null}
          </p>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={pick} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="visually-hidden" tabIndex={-1} aria-hidden="true" onChange={pick} />
    </div>
  );
}
