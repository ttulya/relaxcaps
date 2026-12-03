'use strict';
class EventLogger {
  constructor({clock = {now:() => new Date()}, sink = null, limit = 500} = {}) {
    Object.assign(this, {clock, sink, limit}); this.events = [];
  }
  record(type, details = {}) {
    const allowed = ['requestId','bookingId','paymentId','userId','amount','status','code','method','path'];
    const safe = Object.fromEntries(allowed.filter(key => details[key] !== undefined).map(key => [key, details[key]]));
    const event = {timestamp:this.clock.now().toISOString(), type,
      level:type.includes('error') ? 'error' : type.includes('declined') || type.includes('rejected') ? 'warning' : 'information', ...safe};
    this.events.push(event);
    if (this.events.length > this.limit) this.events.shift();
    // Logging cannot turn a committed operation into an apparent failure.
    try { this.sink?.(event); } catch { /* the in-memory journal remains available */ }
  }
  list() { return structuredClone(this.events).reverse(); }
}
module.exports = {EventLogger};
