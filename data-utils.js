(function(root, factory) {
  const helpers = factory();
  if (typeof module === 'object' && module.exports) module.exports = helpers;
  else root.RelaxData = helpers;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  function filtered(items, filters, kind) {
    const q = (filters.q || '').trim().toLocaleLowerCase('ru');
    const rows = items.filter(item => {
      const text = kind === 'booking' ? [item.id,item.name,item.phone] : [item.name,item.text];
      return (!q || text.some(value => String(value || '').toLocaleLowerCase('ru').includes(q))) &&
        (!filters.from || item.date >= filters.from) && (!filters.to || item.date <= filters.to) &&
        (kind !== 'booking' || ((!filters.status || item.status === filters.status) &&
          (!filters.duration || Number(item.duration) === Number(filters.duration)))) &&
        (kind !== 'review' || !filters.score || Number(item.score) === Number(filters.score));
    });
    const key = (kind === 'booking' ? ['date','duration','name'] : ['date','score','name']).includes(filters.sort) ? filters.sort : 'date';
    const direction = filters.direction === 'asc' ? 1 : -1;
    return rows.sort((a,b) => {
      const left = key === 'date' ? a.date+'T'+(a.time || '') : a[key];
      const right = key === 'date' ? b.date+'T'+(b.time || '') : b[key];
      const comparison = ['duration','score'].includes(key) ? Number(left)-Number(right) : String(left || '').localeCompare(String(right || ''),'ru',{numeric:true});
      return direction * comparison;
    });
  }
  return {filterBookings:(items, filters = {}) => filtered(items,filters,'booking'),
    filterReviews:(items, filters = {}) => filtered(items,filters,'review')};
});
