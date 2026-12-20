// App-wide settings that admins change in the panel (one document per area, e.g. _id "assistant").
import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  {
    _id: String,
    // AI assistant
    aiEnabled: { type: Boolean, default: true },
    keyEnc: { type: String, default: '' }, // Anthropic API key, AES-256-GCM encrypted (never sent to browsers)
    keyHint: { type: String, default: '' }, // last 4 characters, to show which key is saved
    dailyLimit: { type: Number, default: 1500 }, // AI replies per day across the whole app (cost cap)
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true },
);

export default mongoose.models.Setting || mongoose.model('Setting', settingSchema);
