import mongoose from 'mongoose';

// Photos uploaded by store owners (menu items, store cover). Stored in MongoDB so no extra
// storage service is needed. The browser shrinks photos before upload (max ~300 KB each).
const imageSchema = new mongoose.Schema(
  {
    _id: { type: String }, // e.g. "img_3f9a1c2b7d4e5f60"
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    store: { type: String, ref: 'Store', default: null, index: true },
    type: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export default mongoose.models.Image || mongoose.model('Image', imageSchema);
