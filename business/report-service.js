'use strict';
const {fail} = require('./errors');
const {validateDateRange} = require('../validation');
const {filterBookings} = require('../data-utils');

class ReportService {
  constructor({repository, logger, availability}) { Object.assign(this, {repository, logger, availability}); }
  requireAdmin(actor) { if (!actor?.isAdmin) fail('ADMIN_REQUIRED', 'Доступ только для администратора.', actor ? 403 : 401); }
  async summary(actor, filters = {}) {
    this.requireAdmin(actor);
    const error = validateDateRange(filters.from, filters.to);
    if (error) fail('INVALID_DATE_RANGE', error);
    const bookings = filterBookings(await this.repository.listBookings(),filters);
    const ids = new Set(bookings.map(booking => booking.id));
    const payments = (await this.repository.listPayments()).filter(payment => ids.has(payment.bookingId));
    const sum = status => payments.filter(payment => payment.status === status).reduce((total, payment) => total + payment.amount, 0);
    const statuses = Object.fromEntries(['new','processed','done','cancelled'].map(status => [status, bookings.filter(item => item.status === status).length]));
    return {total:bookings.length, statuses, paid:payments.filter(item => item.status === 'paid').length,
      revenue:sum('paid'), refunded:sum('refunded'), pending:bookings.filter(item => item.paymentStatus !== 'paid' && !['cancelled','done'].includes(item.status)).length,
      hours:bookings.filter(item => item.status !== 'cancelled').reduce((total, item) => total + item.duration, 0),
      capacity:this.availability.capsules.length, currency:'KZT', demo:true};
  }
  events(actor) { this.requireAdmin(actor); return this.logger.list(); }
  async report(actor,filters = {}) {
    this.requireAdmin(actor);
    const error = validateDateRange(filters.from,filters.to);
    if (error) fail('INVALID_DATE_RANGE',error);
    if (filters.status && !['new','processed','done','cancelled'].includes(filters.status)) fail('INVALID_STATUS','Выберите корректный статус.');
    if (filters.duration && (!Number.isInteger(Number(filters.duration)) || Number(filters.duration)<1 || Number(filters.duration)>24)) fail('INVALID_DURATION','Продолжительность — целое число от 1 до 24 часов.');
    const bookings = filterBookings(await this.repository.listBookings(),filters);
    const ids = new Set(bookings.map(item=>item.id));
    const payments = (await this.repository.listPayments()).filter(item=>ids.has(item.bookingId));
    return {bookings,summary:{total:bookings.length,hours:bookings.filter(item=>item.status!=='cancelled').reduce((sum,item)=>sum+item.duration,0),
      revenue:payments.filter(item=>item.status==='paid').reduce((sum,item)=>sum+item.amount,0),refunded:payments.filter(item=>item.status==='refunded').reduce((sum,item)=>sum+item.amount,0)},filters,demo:true};
  }
}
module.exports = {ReportService};
