const mongoose = require('mongoose');
const calendarConnectionSchema = new mongoose.Schema({
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Homestay', required: true, index: true },
  roomTypeId: { type: mongoose.Schema.Types.ObjectId, required: true },
  roomTypeName: { type: String, required: true },
  hostEmail: { type: String, required: true, lowercase: true, index: true },
  provider: { type: String, enum: ['airbnb'], default: 'airbnb' },
  importUrl: { type: String, required: true, select: false },
  exportToken: { type: String, required: true, unique: true, select: false },
  lastSyncedAt: Date,
  lastSyncError: { type: String, default: '' },
  active: { type: Boolean, default: true }
}, { timestamps: true });
calendarConnectionSchema.index({ propertyId: 1, roomTypeId: 1, provider: 1 }, { unique: true });
module.exports = mongoose.model('CalendarConnection', calendarConnectionSchema);
