'use strict';
const {fail} = require('./errors');
const {validateBooking} = require('../validation');

class Tariff {
  constructor(id, title, hours, usdCents) {
    if (!Number.isInteger(hours) || hours < 1 || !Number.isInteger(usdCents) || usdCents <= 0)
      fail('INVALID_TARIFF', 'Некорректный тариф.');
    Object.assign(this, {id, title, hours, usdCents});
    Object.freeze(this);
  }
}
class Capsule {
  constructor(id, title) {
    if (!id || !title) fail('INVALID_CAPSULE', 'У капсулы должны быть номер и название.');
    Object.assign(this, {id, title});
    Object.freeze(this);
  }
}
class Booking {
  constructor(values, {now = new Date(), allowPast = false} = {}) {
    const fields = validateBooking(values, {now, allowPast});
    if (Object.keys(fields).length) fail('VALIDATION', Object.values(fields).join(' '), 400, fields);
    Object.assign(this, values, {name:values.name.trim(), duration:Number(values.duration), time:values.time.slice(0, 5)});
  }
  static start(booking) { return new Date(`${booking.date}T${booking.time.slice(0, 5)}:00+05:00`).getTime(); }
  static end(booking) { return Booking.start(booking) + Number(booking.duration) * 3600000; }
  static overlaps(left, right) { return Booking.start(left) < Booking.end(right) && Booking.start(right) < Booking.end(left); }
}
class Payment {
  constructor(values) {
    if (!values.id || !values.bookingId || !Number.isSafeInteger(values.amount) || values.amount <= 0 ||
        !['paid','declined','refunded'].includes(values.status) || !['card','kaspi'].includes(values.method))
      fail('INVALID_PAYMENT', 'Некорректные параметры платежа.');
    Object.assign(this, values, {currency:'KZT', demo:true});
  }
}
module.exports = {Tariff, Capsule, Booking, Payment};
