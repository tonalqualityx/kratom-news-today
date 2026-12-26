"use strict";
// The browser tab and search result title: "Story title — Site name", 80 characters at most.
// A story dated on or after STARTS leaves the site name off when both do not fit. Older stories keep the
// title they have.
const MAX = 80;
const STARTS = "2026-12-27";

module.exports = function pageTitle(title, site, date) {
  const full = `${title} — ${site}`;
  if (!date || full.length <= MAX) return full;
  const d = new Date(date);
  return !isNaN(d) && d.toISOString().slice(0, 10) >= STARTS ? String(title) : full;
};
module.exports.MAX = MAX;
