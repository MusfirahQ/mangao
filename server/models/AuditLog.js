import mongoose from 'mongoose';

// A record of every change an admin makes (who, what, when), shown in the admin panel.
const auditSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorEmail: { type: String, default: '' },
    action: { type: String, required: true }, // e.g. "store.status"
    target: { type: String, default: '' }, // e.g. store id, user email, promo code
    details: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
auditSchema.index({ createdAt: -1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditSchema);
export default AuditLog;

/** Records an admin action. Never throws (logging must not break the action itself). */
export async function audit(req, action, target = '', details = '') {
  try {
    await AuditLog.create({ actor: req.user._id, actorEmail: req.user.email, action, target: String(target), details: String(details).slice(0, 500) });
  } catch (err) { console.error('audit log failed', err); }
}
