'use strict';
const copy = value => value == null ? value : structuredClone(value);
class MemoryRepository {
  constructor() { this.bookings = new Map(); this.payments = new Map(); }
  async initialize() {}
  async listBookings() { return [...this.bookings.values()].map(copy).sort((a,b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)); }
  async getBooking(id) { return copy(this.bookings.get(id) || null); }
  async saveBooking(booking) { this.bookings.set(booking.id, copy(booking)); }
  async deleteBooking(id) { this.bookings.delete(id); }
  async listPayments() { return [...this.payments.values()].map(copy); }
  async getPaymentByKey(key) { return copy([...this.payments.values()].find(item => item.idempotencyKey === key) || null); }
  async saveSettlement(booking, payment) {
    // Prepare both copies before changing either collection: one logical commit.
    const savedBooking = copy(booking), savedPayment = copy(payment);
    this.bookings.set(booking.id, savedBooking);
    this.payments.set(payment.id, savedPayment);
  }
}
module.exports = {MemoryRepository};
