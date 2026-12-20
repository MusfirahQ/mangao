import mongoose from 'mongoose';

// Promo codes, managed by admins. A code is either a flat amount off or a percentage off.
const promoSchema = new mongoose.Schema({
  _id: { type: String }, // the code itself, e.g. "MANGO150"
  type: { type: String, enum: ['flat', 'percent'], default: 'flat' },
  amount: { type: Number, required: true, min: 1 }, // rupees (flat) or percent (1-100)
  maxDiscount: { type: Number, default: 0 }, // cap for percent codes, 0 = no cap
  minOrder: { type: Number, default: 0 }, // subtotal needed to use the code
  firstOrderOnly: { type: Boolean, default: false },
  maxUses: { type: Number, default: 0 }, // total uses across all customers, 0 = unlimited
  uses: { type: Number, default: 0 },
  startsAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  active: { type: Boolean, default: true },
  description: { type: String, default: '' },
}, { timestamps: true });

/** Discount in rupees this promo gives on a subtotal. */
promoSchema.methods.discountFor = function discountFor(subtotal) {
  if (subtotal <= 0) return 0;
  let d = this.type === 'percent' ? Math.floor((subtotal * this.amount) / 100) : this.amount;
  if (this.type === 'percent' && this.maxDiscount > 0) d = Math.min(d, this.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
};

promoSchema.methods.toPublic = function toPublic() {
  return {
    code: this._id, type: this.type, amount: this.amount, maxDiscount: this.maxDiscount, minOrder: this.minOrder,
    firstOrderOnly: this.firstOrderOnly, maxUses: this.maxUses, uses: this.uses, startsAt: this.startsAt,
    expiresAt: this.expiresAt, active: this.active, description: this.description,
  };
};

export default mongoose.models.Promo || mongoose.model('Promo', promoSchema);
