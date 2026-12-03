'use strict';
const {Tariff} = require('./models');
const {fail} = require('./errors');

class PricingService {
  constructor({rate = 480} = {}) {
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) throw new TypeError('Invalid USD/KZT rate');
    this.rate = rate;
    this.tariffs = [new Tariff('basic','Базовый',1,600), new Tariff('standard','Стандарт',2,1000),
      new Tariff('comfort','Комфорт',3,1300), new Tariff('night','Ночной пакет',8,2400)];
  }
  validateDuration(value) {
    const duration = Number(value);
    if (value === '' || value === null || !Number.isInteger(duration) || duration < 1 || duration > 24)
      fail('INVALID_DURATION', 'Продолжительность — целое число от 1 до 24 часов.');
    return duration;
  }
  quote(value) {
    const duration = this.validateDuration(value);
    // Dynamic programming: the cheapest exact combination of existing packages.
    const best = [{usdCents:0, packages:[]}];
    for (let hour = 1; hour <= duration; hour++) {
      best[hour] = {usdCents:Infinity, packages:[]};
      for (const tariff of this.tariffs.filter(item => item.hours <= hour)) {
        const previous = best[hour - tariff.hours];
        const cost = previous.usdCents + tariff.usdCents;
        if (cost < best[hour].usdCents) best[hour] = {usdCents:cost, packages:[...previous.packages, tariff.id]};
      }
    }
    return {duration, ...best[duration], amount:Math.round(best[duration].usdCents * this.rate / 100),
      currency:'KZT', rate:this.rate, rateType:'fixed', demo:true};
  }
  catalog() {
    return {rate:this.rate, currency:'KZT', rateType:'fixed', demo:true,
      tariffs:this.tariffs.map(tariff => ({...tariff, amount:this.quote(tariff.hours).amount}))};
  }
}
module.exports = {PricingService};
