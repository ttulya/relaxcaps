'use strict';
const {validatePassword} = require('../credentials');
function validateAccount(data = {}) {
  const name = /^[\p{L}\p{M}][\p{L}\p{M} '\u2019-]{0,99}$/u;
  if (typeof data.firstName !== 'string' || !name.test(data.firstName.trim()) || typeof data.lastName !== 'string' || !name.test(data.lastName.trim()))
    return 'Имя и фамилия: от 1 до 100 символов, только буквы, пробел, дефис и апостроф.';
  if (typeof data.phone !== 'string' || !/^\d{10,15}$/.test(data.phone)) return 'Телефон: от 10 до 15 цифр, без пробелов и знака +.';
  if (typeof data.login !== 'string' || !/^[A-Za-z0-9_]{3,30}$/.test(data.login)) return 'Логин: 3–30 латинских букв, цифр или символов _.';
  if (data.email !== undefined && (typeof data.email !== 'string' || data.email.trim().length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(data.email.trim()))) return 'Введите корректный адрес электронной почты.';
  return validatePassword(data.password) || null;
}
module.exports = {validateAccount};
