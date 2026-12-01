
const mongoose = require('mongoose');

const guestIdentityDocumentSchema = new mongoose.Schema({
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true
  },
  propertyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Homestay',
    required: true,
    index: true
  },
  guestEmail: {
    type: String,
    required: true,
    lowercase: true,
    index: true
  },
  documentType: {
    type: String,
    required: true,
    enum: [
      'driving_licence',
      'voter_id',
      'passport',
      'masked_aadhaar',
      'other_government_id'
    ]
  },
  originalName: { type: String, required: true },
  mimeType: {
    type: String,
    required: true,
    enum: ['image/jpeg', 'image/png', 'application/pdf']
  },
  encryptedData: { type: Buffer, required: true, select: false },
  iv: { type: Buffer, required: true, select: false },
  authTag: { type: Buffer, required: true, select: false },
  size: { type: Number, required: true },
  deleteAfter: { type: Date, required: true, index: true },
  encryptionVersion: { type: Number, default: 1 },
  verificationStatus: {
    type: String,
    enum: ['pending', 'verified', 'rejected'],
    default: 'pending',
    index: true
  },
  verifiedAt: Date,
  verifiedBy: String
}, { timestamps: true });

// One identity document per booking.
guestIdentityDocumentSchema.index(
  { bookingId: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  'GuestIdentityDocument',
  guestIdentityDocumentSchema
);
