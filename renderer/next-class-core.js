(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SecomNextClass = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function nextClass(occurrences, now) {
    const at = now instanceof Date ? now.getTime() : NaN;
    if (!Number.isFinite(at) || !Array.isArray(occurrences)) return null;
    return occurrences.filter(item => item && typeof item.startAt === 'string' && Number.isFinite(Date.parse(item.startAt)) && Date.parse(item.startAt) >= at)
      .slice().sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0] || null;
  }
  return { nextClass };
});
