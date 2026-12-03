'use strict';
const {randomUUID} = require('crypto');
const {Payment} = require('./models');
const {fail} = require('./errors');

class PaymentService {
  constructor({repository, bookingService, pricing, gateway, logger, clock, lock}) {
    Object.assign(this, {repository, bookingService, pricing, gateway, logger, clock, lock});
  }
  validateRequest(input) {
    if (!['card','kaspi'].includes(input.method)) fail('INVALID_METHOD', 'Выберите способ учебной оплаты.');
    if (typeof input.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(input.idempotencyKey))
      fail('INVALID_PAYMENT_KEY', 'Обновите окно оплаты и повторите попытку.');
    if (input.scenario !== undefined && !['success','decline','unavailable'].includes(input.scenario))
      fail('INVALID_SCENARIO', 'Выберите допустимый сценарий учебной оплаты.');
    if (input.acceptedDemo !== true) fail('DEMO_CONSENT', 'Подтвердите, что это учебная оплата без списания денег.');
  }
  paymentResult(booking, payment) {
    if (payment.status === 'declined') fail('PAYMENT_DECLINED', 'Учебный платёж отклонён. Попробуйте другой сценарий.', 402);
    return {booking, payment};
  }
  async pay(actor, bookingId, input = {}) {
    this.validateRequest(input);
    return this.lock.run(async () => {
      const booking = await this.bookingService.get(actor, bookingId);
      const previous = await this.repository.getPaymentByKey(input.idempotencyKey);
      if (previous) {
        if (previous.bookingId !== bookingId || previous.userId !== actor.id) fail('KEY_CONFLICT', 'Этот запрос оплаты уже использован для другой операции.', 409);
        return this.paymentResult(booking, previous);
      }
      if (actor.id !== booking.userId) fail('PAY_OWNER_REQUIRED', 'Оплатить бронирование может его владелец.', 403);
      if (booking.status === 'cancelled' || booking.status === 'done') fail('BOOKING_CLOSED', 'Закрытое бронирование оплатить нельзя.', 409);
      this.bookingService.ensureUpcoming(booking);
      if (booking.paymentStatus === 'paid') fail('ALREADY_PAID', 'Это бронирование уже оплачено.', 409);
      const amount = booking.amount ?? this.pricing.quote(booking.duration).amount;
      const result = await this.gateway.charge({amount, method:input.method, scenario:input.scenario || 'success'});
      const payment = new Payment({id:randomUUID().replaceAll('-',''), bookingId, userId:actor.id, amount,
        method:input.method, status:result.status, reference:result.reference, idempotencyKey:input.idempotencyKey,
        createdAt:this.clock.now().toISOString(), refundedAt:null});
      const changed = {...booking, amount, currency:'KZT', paymentStatus:result.status === 'paid' ? 'paid' : 'unpaid'};
      await this.repository.saveSettlement(changed, payment);
      this.logger.record(result.status === 'paid' ? 'payment.succeeded' : 'payment.declined',
        {bookingId, paymentId:payment.id, amount, userId:actor.id});
      return this.paymentResult(changed, payment);
    });
  }
  async receipt(actor, id) {
    const booking = await this.bookingService.get(actor, id);
    const payments = (await this.repository.listPayments()).filter(payment => payment.bookingId === id && ['paid','refunded'].includes(payment.status));
    if (!payments.length) fail('RECEIPT_NOT_FOUND', 'У бронирования пока нет квитанции об оплате.', 404);
    return {booking, payment:payments.at(-1), demo:true};
  }
  async cancel(actor, id) {
    return this.lock.run(async () => {
      const booking = await this.bookingService.get(actor, id);
      if (booking.status === 'cancelled') return {booking, refunded:booking.paymentStatus === 'refunded'};
      if (booking.status === 'done') fail('BOOKING_CLOSED', 'Завершённый сеанс отменить нельзя.', 409);
      this.bookingService.ensureUpcoming(booking);
      let payment = null;
      if (booking.paymentStatus === 'paid') {
        payment = (await this.repository.listPayments()).find(item => item.bookingId === id && item.status === 'paid');
        if (!payment) fail('PAYMENT_INCONSISTENT', 'Не удалось найти оплату для возврата. Обратитесь к администратору.', 409);
        await this.gateway.refund(payment);
        payment = {...payment, status:'refunded', refundedAt:this.clock.now().toISOString()};
      }
      const changed = {...booking, status:'cancelled', paymentStatus:payment ? 'refunded' : booking.paymentStatus};
      if (payment) await this.repository.saveSettlement(changed, payment);
      else await this.repository.saveBooking(changed);
      this.logger.record('booking.cancelled', {bookingId:id, userId:actor.id});
      if (payment) this.logger.record('payment.refunded', {bookingId:id, paymentId:payment.id, amount:payment.amount});
      return {booking:changed, refunded:Boolean(payment)};
    });
  }
}
module.exports = {PaymentService};
