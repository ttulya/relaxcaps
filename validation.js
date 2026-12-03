(function(root, factory) {
  const helpers = factory();
  if (typeof module === 'object' && module.exports) module.exports = helpers;
  else root.RelaxValidation = helpers;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const statuses = {new:'Новая', processed:'Обработана', done:'Сеанс завершён', cancelled:'Отменена'};
  // Дата и время объекта бронирования относятся к месту работы RelaxCaps.
  function venueNow(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone:'Asia/Qyzylorda', year:'numeric', month:'2-digit', day:'2-digit',
      hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    }).formatToParts(now).map(p => [p.type,p.value]));
    return {date:`${parts.year}-${parts.month}-${parts.day}`, time:`${parts.hour}:${parts.minute}`};
  }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value+'T00:00:00Z');
    return Number(value.slice(0,4)) >= 1900 && Number(value.slice(0,4)) <= 9999 &&
      !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
  }
  function validateDateRange(from, to) {
    if ((from && !validDate(from)) || (to && !validDate(to))) return 'Укажите существующие даты.';
    if (from && to && from > to) return 'Дата «с» должна быть раньше даты «по» или совпадать с ней.';
    return '';
  }
  function validateBooking(data = {}, {allowPast = false, now = new Date()} = {}) {
    const errors = {};
    if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 200 ||
        !/^[\p{L}\p{M}][\p{L}\p{M} '\u2019-]*$/u.test(data.name.trim()))
      errors.name = 'Введите имя: 2–200 символов, буквы, пробел, дефис или апостроф.';
    if (typeof data.phone !== 'string' || !/^\d{10,15}$/.test(data.phone)) errors.phone = 'Телефон должен содержать от 10 до 15 цифр.';
    if (!validDate(data.date)) errors.date = 'Выберите существующую дату.';
    if (typeof data.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(data.time)) errors.time = 'Укажите время от 00:00 до 23:59.';
    const duration = Number(data.duration);
    if (data.duration === '' || data.duration === null || !Number.isInteger(duration) || duration < 1 || duration > 24)
      errors.duration = 'Продолжительность — целое число от 1 до 24 часов.';
    if (!allowPast && !errors.date && !errors.time) {
      const current = venueNow(now);
      if (data.date < current.date) errors.date = 'Нельзя выбрать прошедшую дату.';
      else if (data.date === current.date && data.time.slice(0,5) < current.time) errors.time = 'Выберите время, которое ещё не наступило.';
    }
    return errors;
  }
  return {statuses, venueNow, validDate, validateDateRange, validateBooking};
});
