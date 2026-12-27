// The numbered listing pages (page 2 and up) a set of briefings makes, one address per line. The daily publish
// uses it to tell the update check which pages a day's stories add.
//
//   node scripts/listing-pages.js <site dir> [more briefing files...]
const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const [site, ...extra] = process.argv.slice(2);
const dir = path.join(site, 'content', 'briefings');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => path.join(dir, f)).concat(extra);
const tags = files.map(f => [].concat(matter(fs.readFileSync(f, 'utf8')).data.tags || []));

const LISTINGS = [
  ['regulation', 'src/regulation/index.njk'],
  ['business', 'src/business/index.njk'],
  ['science', 'src/science/index.njk'],
  ['archive', 'src/archive.njk'],
];

for (const [name, template] of LISTINGS) {
  const file = path.join(site, template);
  if (!fs.existsSync(file)) continue;
  const size = matter(fs.readFileSync(file, 'utf8')).data.pagination.size;
  const count = name === 'archive' ? tags.length : tags.filter(t => t.includes(name)).length;
  for (let n = 2; n <= Math.ceil(count / size); n++) console.log(`/${name}/page/${n}/`);
}
