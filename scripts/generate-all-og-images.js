const fs = require('fs');
const path = require('path');
const matter = require('gray-matter');

const CONTENT_DIRS = [
  path.join(__dirname, '..', 'content', 'briefings'),
  path.join(__dirname, '..', 'content', 'reports'),
  path.join(__dirname, '..', 'content', 'industry-perspective'),
];
const OG_DIR = path.join(__dirname, '..', 'src', 'assets', 'og-images');
const generateOgImage = require('./generate-og-image');

if (!fs.existsSync(OG_DIR)) {
  fs.mkdirSync(OG_DIR, { recursive: true });
}

const files = CONTENT_DIRS.flatMap(dir =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(f => path.join(dir, f))
    : []
);
const BEAT_PRIORITY = ['regulation', 'business', 'science'];

let generated = 0;
let skipped = 0;

const jobs = [];

files.forEach(file => {
  const raw = fs.readFileSync(file, 'utf8');
  let parsed;
  try {
    parsed = matter(raw);
  } catch {
    console.warn(`Skipping ${file}: could not parse frontmatter`);
    return;
  }

  const { slug, title, tags, date } = parsed.data;
  if (!slug || !title) {
    console.warn(`Skipping ${file}: missing slug or title`);
    return;
  }

  const outPath = path.join(OG_DIR, `${slug}.png`);
  if (fs.existsSync(outPath)) {
    skipped++;
    return;
  }

  const beat = (tags || []).find(t => BEAT_PRIORITY.includes(t)) || '';
  const dateStr = date ? new Date(date).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
  }) : '';

  jobs.push({ file, slug, title, beat, date: dateStr });
});

// A few at a time: one image needs about 50 ms, and the site has hundreds.
async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    try {
      await generateOgImage(job);
      generated++;
    } catch (err) {
      console.error(`Failed to generate OG image for ${job.file}: ${err.message}`);
      process.exitCode = 1;
    }
  }
}

Promise.all(Array.from({ length: 6 }, worker)).then(() => {
  console.log(`OG images: ${generated} generated, ${skipped} already existed.`);
});
