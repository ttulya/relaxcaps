'use strict';
const {randomUUID} = require('crypto');
const {Booking} = require('./models');
const {fail} = require('./errors');

const transitions = Object.freeze({new:['processed','cancelled'], processed:['done','cancelled'], done:[], cancelled:[]});
class BookingService {
  constructor({repository, pricing, availability, logger, clock, lock}) {
    Object.assign(this, {repository, pricing, availability, logger, clock, lock});
  }
  authorize(actor) { if (!actor?.id) fail('AUTH_REQUIRED', 'Сначала войдите в аккаунт.', 401); }
  withPrice(booking) {
    if (booking.amount != null) return booking;
    const quote = this.pricing.quote(booking.duration);
    return {...booking, amount:quote.amount, usdCents:quote.usdCents, rate:quote.rate, currency:'KZT', paymentStatus:booking.paymentStatus || 'unpaid'};
  }
  async get(actor, id) {
    this.authorize(actor);
    const booking = await this.repository.getBooking(id);
    if (!booking || (!actor.isAdmin && booking.userId !== actor.id)) fail('BOOKING_NOT_FOUND', 'Бронирование не найдено.', 404);
    return this.withPrice(booking);
  }
  async list(actor) {
    this.authorize(actor);
    return (await this.repository.listBookings()).filter(booking => actor.isAdmin || booking.userId === actor.id).map(booking => this.withPrice(booking));
  }
  async create(actor, input) {
    this.authorize(actor);
    return this.lock.run(async () => {
      const values = new Booking(input, {now:this.clock.now()});
      const quote = this.pricing.quote(values.duration);
      const capsuleId = await this.availability.allocate(values);
      const booking = {...values, id:randomUUID().replaceAll('-',''), userId:actor.id, status:'new',
        capsuleId, amount:quote.amount, usdCents:quote.usdCents, rate:quote.rate, currency:'KZT',
        paymentStatus:'unpaid', createdAt:this.clock.now().toISOString()};
      // Only whitelisted values are accepted from the user.
      const safe = Object.fromEntries(['id','userId','name','phone','date','time','duration','status','capsuleId','amount','usdCents','rate','currency','paymentStatus','createdAt'].map(key => [key, booking[key]]));
      await this.repository.saveBooking(safe);
      this.logger.record('booking.created', {bookingId:safe.id, userId:actor.id});
      return safe;
    });
  }
  ensureUpcoming(booking) {
    if (Booking.start(booking) <= this.clock.now().getTime()) fail('BOOKING_STARTED', 'Сеанс уже начался. Изменения и отмена недоступны.', 409);
  }
  assertTransition(actor, booking, next) {
    if (!actor.isAdmin) fail('ADMIN_REQUIRED', 'Статус изменяет только администратор.', 403);
    if (!transitions[booking.status]?.includes(next)) fail('INVALID_TRANSITION', 'Такой переход статуса запрещён.', 409);
    if (next === 'processed' && booking.paymentStatus !== 'paid') fail('PAYMENT_REQUIRED', 'Сначала необходимо оплатить бронирование.', 409);
    if (next === 'done' && Booking.end(booking) > this.clock.now().getTime()) fail('SESSION_NOT_FINISHED', 'Нельзя завершить сеанс до окончания забронированного времени.', 409);
  }
  async update(actor, id, input = {}) {
    return this.lock.run(async () => {
      const current = await this.get(actor, id);
      const details = ['name','phone','date','time','duration'].filter(key => Object.hasOwn(input, key));
      if (Object.hasOwn(input, 'status') && input.status !== current.status) this.assertTransition(actor, current, input.status);
      if (input.status === 'cancelled' && current.status !== 'cancelled') fail('USE_CANCEL', 'Используйте действие «Отменить», чтобы корректно оформить возврат.', 409);
      if (!details.length && !Object.hasOwn(input,'status')) fail('EMPTY_UPDATE', 'Передайте данные для изменения бронирования.');
      let changed = {...current};
      if (details.length) {
        if (['cancelled','done'].includes(current.status)) fail('BOOKING_CLOSED', 'Закрытое бронирование нельзя редактировать.', 409);
        this.ensureUpcoming(current);
        const values = new Booking({...current, ...Object.fromEntries(details.map(key => [key, input[key]]))}, {now:this.clock.now()});
        if (current.paymentStatus === 'paid' && Number(values.duration) !== Number(current.duration))
          fail('PAID_DURATION', 'Для изменения длительности отмените оплаченную бронь с возвратом и создайте новую.', 409);
        changed = {...values, capsuleId:await this.availability.allocate(values, id)};
        if (current.paymentStatus !== 'paid') {
          const quote = this.pricing.quote(values.duration);
          Object.assign(changed, {amount:quote.amount, usdCents:quote.usdCents, rate:quote.rate});
        }
      }
      changed.status = input.status ?? current.status;
      await this.repository.saveBooking(changed);
      this.logger.record('booking.updated', {bookingId:id, status:changed.status, userId:actor.id});
      return changed;
    });
  }
  async remove(actor, id) {
    return this.lock.run(async () => {
      const booking = await this.get(actor, id);
      if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded') fail('PAYMENT_HISTORY', 'Запись с оплатой сохраняется для истории. Используйте отмену с возвратом.', 409);
      this.ensureUpcoming(booking);
      await this.repository.deleteBooking(id);
      this.logger.record('booking.deleted', {bookingId:id, userId:actor.id});
      return {ok:true};
    });
  }
}
module.exports = {BookingService, transitions};
