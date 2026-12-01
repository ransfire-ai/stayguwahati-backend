const mongoose = require('mongoose');
const externalCalendarEventSchema = new mongoose.Schema({
  connectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CalendarConnection', required: true, index: true },
  propertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Homestay', required: true, index: true },
  roomTypeId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  provider: { type: String, enum: ['airbnb'], default: 'airbnb' },
  uid: { type: String, required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ['active', 'cancelled'], default: 'active' }
}, { timestamps: true });
externalCalendarEventSchema.index({ connectionId: 1, uid: 1 }, { unique: true });
externalCalendarEventSchema.index({ propertyId: 1, roomTypeId: 1, startDate: 1, endDate: 1 });
module.exports = mongoose.model('ExternalCalendarEvent', externalCalendarEventSchema);
