import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    _id: { type: String }, // e.g. "kfc-1"
    store: { type: String, ref: 'Store', required: true, index: true },
    section: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, enum: ['food', 'groceries', 'essentials'], required: true },
    price: { type: Number, required: true, min: 1 },
    image: { type: String, default: '' },
    description: { type: String, default: '', maxlength: 200 },
    featured: { type: Boolean, default: false },
    isNew: { type: Boolean, default: false },
    available: { type: Boolean, default: true },
    sort: { type: Number, default: 0 },
    // Choices like "Size" (pick 1) or "Extras" (pick up to 3). Each choice can add to the price.
    optionGroups: {
      type: [{
        name: { type: String, required: true, trim: true, maxlength: 40 },
        min: { type: Number, default: 0, min: 0, max: 10 }, // 1 = required
        max: { type: Number, default: 1, min: 1, max: 10 },
        choices: {
          type: [{ name: { type: String, required: true, trim: true, maxlength: 40 }, price: { type: Number, default: 0, min: 0, max: 100000 } }],
          default: [],
        },
      }],
      default: [],
    },
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

productSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id, vendorId: this.store, section: this.section, name: this.name, category: this.category,
    price: this.price, image: this.image, description: this.description, featured: this.featured,
    isNew: this.isNew, available: this.available,
    optionGroups: this.optionGroups.map((g) => ({
      id: g._id.toString(), name: g.name, min: g.min, max: g.max,
      choices: g.choices.map((c) => ({ id: c._id.toString(), name: c.name, price: c.price })),
    })),
  };
};

/** Validates option groups sent by a store owner. Returns clean groups or throws via `bad`. */
export function cleanOptionGroups(raw, bad) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) bad('Options must be a list.');
  if (raw.length > 8) bad('An item can have up to 8 option groups.');
  return raw.map((g) => {
    const name = String(g?.name || '').trim().slice(0, 40);
    if (!name) bad('Give every option group a name, e.g. Size or Extras.');
    const choices = (Array.isArray(g.choices) ? g.choices : []).slice(0, 20).map((c) => {
      const cn = String(c?.name || '').trim().slice(0, 40);
      const price = Number(c?.price || 0);
      if (!cn) bad(`Give every choice in “${name}” a name.`);
      if (!Number.isInteger(price) || price < 0 || price > 100000) bad(`Extra price for “${cn}” must be a whole number of rupees.`);
      return { ...(c.id && /^[a-f0-9]{24}$/.test(c.id) ? { _id: c.id } : {}), name: cn, price };
    });
    if (!choices.length) bad(`Add at least one choice to “${name}”.`);
    const min = Math.max(0, Math.min(choices.length, Number(g.min) || 0));
    const max = Math.max(1, Math.max(min, Math.min(choices.length, Number(g.max) || 1)));
    return { ...(g.id && /^[a-f0-9]{24}$/.test(g.id) ? { _id: g.id } : {}), name, min, max, choices };
  });
}

export default mongoose.models.Product || mongoose.model('Product', productSchema);
