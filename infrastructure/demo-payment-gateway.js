'use strict';
const {randomUUID} = require('crypto');
const {fail} = require('../business/errors');
class DemoPaymentGateway {
  async charge({amount, method, scenario}) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || !['card','kaspi'].includes(method)) fail('INVALID_PAYMENT', 'Некорректные параметры платежа.');
    if (scenario === 'unavailable') fail('GATEWAY_UNAVAILABLE', 'Учебный платёжный сервис временно недоступен. Повторите попытку.', 503);
    return {status:scenario === 'decline' ? 'declined' : 'paid', reference:'DEMO-' + randomUUID()};
  }
  async refund(payment) {
    if (payment.status !== 'paid') fail('INVALID_REFUND', 'Возврат возможен только для оплаченного бронирования.', 409);
    return {ok:true, reference:payment.reference};
  }
}
module.exports = {DemoPaymentGateway};
