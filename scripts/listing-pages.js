// The numbered listing pages (page 2 and up) a set of briefings makes, one address per line. The daily publish
// uses it to tell the update check which pages a day's stories add.
//
//   node scripts/listing-pages.js <site dir> [more briefing files...]
//   node scripts/listing-pages.js --with-feed-ad <site dir> [more briefing files...]
//
// --with-feed-ad prints instead the listing pages, page 1 included, with enough stories to show the shop ad in the feed.
const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const args = process.argv.slice(2);
const adOnly = args[0] === '--with-feed-ad';
if (adOnly) args.shift();
const [site, ...extra] = args;
const dir = path.join(site, 'content', 'briefings');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => path.join(dir, f)).concat(extra);
const tags = files.map(f => [].concat(matter(fs.readFileSync(f, 'utf8')).data.tags || []));

const LISTINGS = [
  ['regulation', 'src/regulation/index.njk'],
  ['business', 'src/business/index.njk'],
  ['science', 'src/science/index.njk'],
  ['archive', 'src/archive.njk'],
];

// How many stories a page needs before its layout shows the in-feed ad; Infinity for a layout without one.
function storiesBeforeAd(layout) {
  const file = path.join(site, '_includes', layout || '');
  if (!layout || !fs.existsSync(file)) return Infinity;
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes('ad-in-feed.njk')) return Infinity;
  const spot = text.match(/loop\.index0 == (\d+) %\}\s*\{% include "components\/ad-in-feed\.njk"/);
  if (!spot) throw new Error(`${layout} shows the in-feed ad in a way this script cannot read`);
  return Number(spot[1]) + 1;
}

for (const [name, template] of LISTINGS) {
  const file = path.join(site, template);
  if (!fs.existsSync(file)) continue;
  const { layout, pagination } = matter(fs.readFileSync(file, 'utf8')).data;
  const count = name === 'archive' ? tags.length : tags.filter(t => t.includes(name)).length;
  const needed = adOnly ? storiesBeforeAd(layout) : 0;
  for (let n = adOnly ? 1 : 2; n <= Math.ceil(count / pagination.size); n++) {
    if (count - (n - 1) * pagination.size < needed) continue;
    console.log(n === 1 ? `/${name}/` : `/${name}/page/${n}/`);
  }
}
