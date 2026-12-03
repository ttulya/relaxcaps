'use strict';
const {Booking, Capsule} = require('./models');
const {fail} = require('./errors');
const {validDate} = require('../validation');

class AvailabilityService {
  constructor({repository, pricing, capacity = 6}) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) throw new TypeError('Invalid capsule capacity');
    Object.assign(this, {repository, pricing});
    this.capsules = Array.from({length:capacity}, (_, index) => new Capsule(`C${index + 1}`, `Капсула ${index + 1}`));
  }
  validateSlot(slot) {
    this.pricing.validateDuration(slot.duration);
    if (!validDate(slot.date) || typeof slot.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time))
      fail('INVALID_SLOT', 'Укажите существующие дату и время.');
  }
  async check(slot, excludeId = null) {
    this.validateSlot(slot);
    const bookings = await this.repository.listBookings();
    const busy = bookings.filter(booking => booking.id !== excludeId && booking.status !== 'cancelled' && Booking.overlaps(slot, booking));
    const occupied = new Set(busy.map(booking => booking.capsuleId).filter(Boolean));
    // Old SQL bookings have no capsule number. They still reserve capacity.
    let legacy = busy.filter(booking => !booking.capsuleId).length;
    const free = this.capsules.filter(capsule => !occupied.has(capsule.id)).filter(() => legacy-- <= 0);
    return {available:free.length, capacity:this.capsules.length, capsules:free, date:slot.date, time:slot.time, duration:Number(slot.duration)};
  }
  async allocate(slot, excludeId = null) {
    const result = await this.check(slot, excludeId);
    if (!result.available) fail('NO_CAPACITY', 'На это время нет свободных капсул. Выберите другое время.', 409);
    return result.capsules[0].id;
  }
}
module.exports = {AvailabilityService};
