'use strict';

class BusinessError extends Error {
  constructor(code, message, status = 400, fields = undefined) {
    super(message);
    this.name = 'BusinessError';
    Object.assign(this, {code, status, fields});
  }
}
const fail = (code, message, status = 400, fields) => { throw new BusinessError(code, message, status, fields); };
module.exports = {BusinessError, fail};
