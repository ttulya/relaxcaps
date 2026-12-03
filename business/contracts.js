'use strict';

// Structural contracts are checked at the composition root. Both repository
// implementations and test doubles provide the same Promise-based operations.
const contracts = Object.freeze({
  IRepository:['initialize','listBookings','getBooking','saveBooking','saveSettlement','deleteBooking','listPayments','getPaymentByKey'],
  IPaymentGateway:['charge','refund'],
  IEventLogger:['record','list'],
  IClock:['now'],
  IOperationLock:['run'],
  IAuthProvider:['initialize','middleware','router','createAccount']
});
function assertContract(value, name) {
  for (const method of contracts[name] || []) {
    if (typeof value?.[method] !== 'function') throw new TypeError(`${name}.${method} must be a function`);
  }
  return value;
}
module.exports = {contracts, assertContract};
