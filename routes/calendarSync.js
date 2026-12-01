const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const CalendarConnection = require('../models/CalendarConnection');
const ExternalCalendarEvent = require('../models/ExternalCalendarEvent');
const Homestay = require('../models/Homestay');
const router = express.Router();

function ownerEmailOf(property) {
  return String(property?.ownerEmail || property?.host?.email || '').trim().toLowerCase();
}
function isAllowedAirbnbUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && ['airbnb.com', 'www.airbnb.com'].includes(u.hostname.toLowerCase()) && !u.username && !u.password;
  } catch { return false; }
}
function unfoldIcs(text) {
  return String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
}
function parseIcsDate(line) {
  if (!line) return null;
  const value = line.split(':').slice(1).join(':').trim();
  if (/^\d{8}$/.test(value)) return new Date(Date.UTC(+value.slice(0,4), +value.slice(4,6)-1, +value.slice(6,8)));
  const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/);
  if (!m) return null;
  return value.endsWith('Z')
    ? new Date(Date.UTC(+m[1], +m[2]-1, +m[3], +m[4], +m[5], +m[6]))
    : new Date(+m[1], +m[2]-1, +m[3], +m[4], +m[5], +m[6]);
}
function parseCalendar(text) {
  const lines = unfoldIcs(text);
  const events = [];
  let current = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { current = {}; continue; }
    if (line === 'END:VEVENT' && current) {
      if (current.uid && current.start && current.end && current.end > current.start) events.push(current);
      current = null; continue;
    }
    if (!current) continue;
    const colon = line.indexOf(':'); if (colon < 0) continue;
    const key = line.slice(0, colon).split(';')[0].toUpperCase();
    if (key === 'UID') current.uid = line.slice(colon + 1).trim();
    if (key === 'DTSTART') current.start = parseIcsDate(line);
    if (key === 'DTEND') current.end = parseIcsDate(line);
    if (key === 'STATUS') current.cancelled = line.slice(colon + 1).trim().toUpperCase() === 'CANCELLED';
  }
  return events;
}
async function syncConnection(connection) {
  const selected = await CalendarConnection.findById(connection._id).select('+importUrl');
  if (!selected || !selected.active) return;
  try {
    if (!isAllowedAirbnbUrl(selected.importUrl)) throw new Error('Only HTTPS Airbnb calendar URLs are accepted.');
    const response = await fetch(selected.importUrl, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'StayGuwahatiCalendarSync/1.0' } });
    if (!response.ok || response.status >= 300) throw new Error(`Airbnb calendar returned HTTP ${response.status}. Check that the iCal link is valid and public.`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > 2 * 1024 * 1024) throw new Error('Calendar feed is larger than 2 MB.');
    const ics = await response.text();
    if (ics.length > 2 * 1024 * 1024 || !ics.includes('BEGIN:VCALENDAR')) throw new Error('The URL did not return a valid iCalendar feed.');
    const events = parseCalendar(ics);
    const ids = [];
    for (const event of events) {
      ids.push(event.uid);
      await ExternalCalendarEvent.findOneAndUpdate(
        { connectionId: selected._id, uid: event.uid },
        { $set: { propertyId: selected.propertyId, roomTypeId: selected.roomTypeId, provider: 'airbnb', startDate: event.start, endDate: event.end, status: event.cancelled ? 'cancelled' : 'active' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    await ExternalCalendarEvent.updateMany({ connectionId: selected._id, ...(ids.length ? { uid: { $nin: ids } } : {}) }, { $set: { status: 'cancelled' } });
    selected.lastSyncedAt = new Date(); selected.lastSyncError = ''; await selected.save();
    return { count: events.filter(e => !e.cancelled).length };
  } catch (error) {
    selected.lastSyncError = String(error.message || 'Calendar sync failed').slice(0, 300); await selected.save();
    throw error;
  }
}
async function loadOwnedProperty(req, res, propertyId) {
  if (!mongoose.Types.ObjectId.isValid(propertyId)) { res.status(400).json({ success: false, message: 'Invalid property ID.' }); return null; }
  const property = await Homestay.findById(propertyId);
  if (!property) { res.status(404).json({ success: false, message: 'Property not found.' }); return null; }
  if (ownerEmailOf(property) !== String(req.user?.email || '').toLowerCase()) { res.status(403).json({ success: false, message: 'You are not authorized to manage this property.' }); return null; }
  return property;
}
router.get('/properties/:propertyId', async (req, res) => {
  try {
    const property = await loadOwnedProperty(req, res, req.params.propertyId); if (!property) return;
    const rows = await CalendarConnection.find({ propertyId: property._id, active: true }).select('+exportToken').lean();
    return res.json({ success: true, data: rows.map(x => ({ id: x._id, roomTypeId: x.roomTypeId, roomTypeName: x.roomTypeName, lastSyncedAt: x.lastSyncedAt, lastSyncError: x.lastSyncError, exportUrl: `${process.env.API_BASE_URL || 'https://stayguwahati-backend.onrender.com'}/api/calendar/airbnb/${x.exportToken}.ics` })) });
  } catch (e) { return res.status(500).json({ success: false, message: 'Unable to load calendar connections.' }); }
});
router.post('/properties/:propertyId/connect', async (req, res) => {
  try {
    const property = await loadOwnedProperty(req, res, req.params.propertyId); if (!property) return;
    const { roomTypeId, importUrl } = req.body || {};
    const room = (property.roomTypes || []).find(r => String(r._id) === String(roomTypeId));
    if (!room) return res.status(400).json({ success: false, message: 'Choose a valid room category for this calendar.' });
    if (!isAllowedAirbnbUrl(importUrl)) return res.status(400).json({ success: false, message: 'Paste an HTTPS Airbnb iCal export URL.' });
    const existing = await CalendarConnection.findOne({ propertyId: property._id, roomTypeId });
    const connection = existing || new CalendarConnection({ propertyId: property._id, roomTypeId, roomTypeName: room.name, hostEmail: ownerEmailOf(property), exportToken: crypto.randomBytes(32).toString('hex') });
    connection.roomTypeName = room.name; connection.hostEmail = ownerEmailOf(property); connection.importUrl = String(importUrl).trim(); connection.active = true;
    await connection.save();
    await syncConnection(connection);
    const safe = await CalendarConnection.findById(connection._id).select('+exportToken').lean();
    return res.json({ success: true, message: 'Airbnb calendar connected and synced.', data: { id: safe._id, roomTypeId: safe.roomTypeId, roomTypeName: safe.roomTypeName, lastSyncedAt: safe.lastSyncedAt, exportUrl: `${process.env.API_BASE_URL || 'https://stayguwahati-backend.onrender.com'}/api/calendar/airbnb/${safe.exportToken}.ics` } });
  } catch (e) { return res.status(400).json({ success: false, message: e.message || 'Unable to connect Airbnb calendar.' }); }
});
router.post('/connections/:id/sync', async (req, res) => {
  try {
    const c = await CalendarConnection.findById(req.params.id); if (!c) return res.status(404).json({ success: false, message: 'Calendar connection not found.' });
    const property = await loadOwnedProperty(req, res, c.propertyId); if (!property) return;
    const result = await syncConnection(c); return res.json({ success: true, message: 'Calendar synced.', importedEvents: result?.count || 0, lastSyncedAt: new Date() });
  } catch (e) { return res.status(502).json({ success: false, message: e.message || 'Calendar sync failed.' }); }
});
router.delete('/connections/:id', async (req, res) => {
  try {
    const c = await CalendarConnection.findById(req.params.id); if (!c) return res.status(404).json({ success: false, message: 'Calendar connection not found.' });
    const property = await loadOwnedProperty(req, res, c.propertyId); if (!property) return;
    await ExternalCalendarEvent.deleteMany({ connectionId: c._id }); await c.deleteOne();
    return res.json({ success: true, message: 'Calendar disconnected.' });
  } catch (e) { return res.status(500).json({ success: false, message: 'Unable to disconnect calendar.' }); }
});
router.exportFeed = async function exportFeed(req, res) {
  try {
    const c = await CalendarConnection.findOne({ exportToken: req.params.token, active: true }).select('+exportToken');
    if (!c) return res.status(404).send('Not found');
    const bookings = await require('../models/Booking').find({ propertyId: c.propertyId, roomTypeId: c.roomTypeId, status: { $in: ['Requested', 'Confirmed'] } }).select('checkInDate checkOutDate _id');
    const dt = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//StayGuwahati//Room Availability//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
    for (const b of bookings) lines.push('BEGIN:VEVENT', `UID:stayguwahati-${b._id}@stayguwahati.in`, `DTSTAMP:${dt(new Date())}`, `DTSTART:${dt(b.checkInDate)}`, `DTEND:${dt(b.checkOutDate)}`, 'SUMMARY:Unavailable', 'END:VEVENT');
    lines.push('END:VCALENDAR');
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' }); return res.send(lines.join('\r\n'));
  } catch (e) { return res.status(500).send('Calendar unavailable'); }
};

router.syncAll = async function syncAll() {
  const rows = await CalendarConnection.find({ active: true }).select('_id');
  for (const row of rows) { try { await syncConnection(row); } catch (e) { console.error('[ICAL SYNC]', row._id, e.message); } }
};
module.exports = router;
