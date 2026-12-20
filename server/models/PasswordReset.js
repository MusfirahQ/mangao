import mongoose from 'mongoose';

// One-time password reset links. Only a hash of the token is stored, so a database leak
// can't be used to reset passwords. Links expire after 24 hours and work once.
const tokenSchema = new mongoose.Schema({
  _id: { type: String }, // sha256 of the token in the link
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true });
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 }); // tidy up a week after expiry
export const ResetToken = mongoose.models.ResetToken || mongoose.model('ResetToken', tokenSchema);

// "I forgot my password" requests. An admin checks the person's identity, then creates a link.
// (Sending links automatically by SMS/email needs a provider account, which can be added later.)
const requestSchema = new mongoose.Schema({
  email: { type: String, default: '' },
  phone: { type: String, default: '' },
  note: { type: String, default: '', maxlength: 300 },
  status: { type: String, enum: ['open', 'done'], default: 'open' },
}, { timestamps: true });
requestSchema.index({ status: 1, createdAt: -1 });
export const ResetRequest = mongoose.models.ResetRequest || mongoose.model('ResetRequest', requestSchema);
